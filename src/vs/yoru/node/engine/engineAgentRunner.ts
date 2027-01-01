/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from 'fs';
import { AsyncIterableProducer } from '../../../base/common/async.js';
import { basename, join } from '../../../base/common/path.js';
import { AgentEvent, IAgentDone } from '../../common/engine/engineAgent.js';
import { AgentAction, PolicyDecision } from '../../common/engine/enginePolicy.js';
import { IAgentAdapter, IAgentRequest, IAgentSession } from './engineAdapter.js';
import { AuditLog } from './engineAudit.js';
import { IEngineLog } from './engineLog.js';
import { IPolicyContext, PolicyGate, targetOf } from './enginePolicyGate.js';
import { maskSecretsIn } from './engineSecrets.js';

export interface IRunSubject {
	readonly taskId: number;
	/** The id in the `runs` table. */
	readonly runId: number;
	readonly defaultBranch: string;
}

/**
 * The only way to start an agent. It puts the safety rules around the adapter's session:
 * - the agent gets its own settings for this run, made from the rules, and they are deleted afterwards;
 * - its permission requests are answered by the {@link PolicyGate};
 * - its commands and file changes are in the audit log before anyone hears of them;
 * - secrets are masked in every event, so the events can be stored and shown.
 */
export class AgentRunner {

	/** @param folder Where the settings go: `<folder>/<id of the run>`. */
	constructor(
		private readonly folder: string,
		private readonly gate: PolicyGate,
		private readonly audit: AuditLog,
		private readonly log: IEngineLog,
	) { }

	/** Never throws, as with {@link IAgentAdapter.start}. */
	start(adapter: IAgentAdapter, request: IAgentRequest, subject: IRunSubject): IAgentSession {
		return new GuardedSession(join(this.folder, String(subject.runId)), adapter, request, subject, this.gate, this.audit, this.log);
	}
}

class GuardedSession implements IAgentSession {

	readonly events: AsyncIterable<AgentEvent>;

	private readonly ended: Promise<void>;
	private readonly context: IPolicyContext;
	private session: IAgentSession | undefined;
	private isStopped = false;
	private isOver = false;

	constructor(
		private readonly settingsDir: string,
		private readonly adapter: IAgentAdapter,
		private readonly request: IAgentRequest,
		private readonly subject: IRunSubject,
		private readonly gate: PolicyGate,
		private readonly audit: AuditLog,
		private readonly log: IEngineLog,
	) {
		this.context = { ...subject, actor: adapter.id, mode: request.mode, cwd: request.cwd };
		let onEnded: () => void;
		this.ended = new Promise(resolve => onEnded = resolve);
		this.events = new AsyncIterableProducer(async emitter => {
			try {
				emitter.emitOne(maskSecretsIn(await this.run(event => emitter.emitOne(maskSecretsIn(event)))));
			} finally {
				onEnded();
			}
		});
	}

	/** Missing until the agent runs, and when it cannot pause. */
	get pause(): (() => Promise<void>) | undefined {
		return this.session?.pause?.bind(this.session);
	}

	get resume(): (() => Promise<void>) | undefined {
		return this.session?.resume?.bind(this.session);
	}

	async stop(): Promise<void> {
		this.isStopped = true;
		await this.session?.stop();
		await this.ended;
	}

	private async run(emit: (event: AgentEvent) => void): Promise<IAgentDone> {
		let done: IAgentDone;
		try {
			done = await this.runAgent(emit);
		} catch (error) {
			this.log.error(`run ${this.subject.runId} of task ${this.subject.taskId} was ended`, error);
			emit({ type: 'error', problem: 'other', message: `The run was ended: ${error instanceof Error ? error.message : error}` });
			await this.session?.stop().catch(error => emit({ type: 'error', problem: 'other', message: error.message }));
			done = { type: 'done', outcome: 'failed' };
		}
		this.isOver = true;
		await fs.promises.rm(this.settingsDir, { recursive: true, force: true }).catch(error => this.log.error(`could not delete ${this.settingsDir}`, error));
		return done;
	}

	private async runAgent(emit: (event: AgentEvent) => void): Promise<IAgentDone> {
		const { files, notEnforced } = this.adapter.permissions(this.gate.rules(this.context));
		await this.writeSettings(files);
		await this.record('run', undefined, { mode: this.request.mode, model: this.request.model, notEnforced });
		if (notEnforced.length) {
			emit({ type: 'rules_not_enforced', rules: notEnforced });
		}
		if (this.isStopped) {
			return { type: 'done', outcome: 'stopped' };
		}
		this.session = this.adapter.start({ ...this.request, settingsDir: this.settingsDir, ask: action => this.ask(action, emit) });
		for await (const event of this.session.events) {
			if (event.type === 'done') {
				return event;
			}
			emit(await this.check(event));
		}
		throw new Error('the agent ended without a result');
	}

	/** Agents cannot change these files without the gate saying no: see the rule `engine_files`. */
	private async writeSettings(files: Readonly<Record<string, string>>): Promise<void> {
		await fs.promises.rm(this.settingsDir, { recursive: true, force: true }); // from before a crash
		await fs.promises.mkdir(this.settingsDir, { recursive: true, mode: 0o700 });
		for (const [name, content] of Object.entries(files)) {
			if (name !== basename(name) || name === '..') {
				throw new Error(`${name} is not the name of a file`);
			}
			await fs.promises.writeFile(join(this.settingsDir, name), content, { mode: 0o600, flag: 'wx' });
		}
	}

	private async ask(action: AgentAction, emit: (event: AgentEvent) => void): Promise<PolicyDecision> {
		const decision: PolicyDecision = this.isStopped || this.isOver
			? { allowed: false, rule: 'no_tools', reason: 'The run is over.' }
			: await this.gate.ask(this.context, action);
		if (!decision.allowed && !this.isOver) {
			emit({ type: 'denied', action: action.type, target: targetOf(action), rule: decision.rule, reason: decision.reason });
		}
		return decision;
	}

	/** Puts what the agent did in the audit log, with the rule that it broke if it did. */
	private async check(event: AgentEvent): Promise<AgentEvent> {
		if (event.type !== 'command' && event.type !== 'file_write' && event.type !== 'file_read') {
			return event;
		}
		const rule = this.gate.check(this.context, event);
		if (event.type !== 'file_read' || rule) {
			const exitCode = event.type === 'command' ? event.exitCode : undefined;
			await this.record(event.type, targetOf(event), { exitCode, rule });
		}
		return rule ? { ...event, rule } : event;
	}

	private record(action: 'run' | 'command' | 'file_read' | 'file_write', target: string | undefined, detail: Record<string, unknown>): Promise<void> {
		const { taskId, runId } = this.subject;
		return this.audit.record({ taskId, runId, actor: this.adapter.id, action, target, detail });
	}
}
