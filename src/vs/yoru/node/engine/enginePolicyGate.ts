/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { raceTimeout } from '../../../base/common/async.js';
import { AgentAction, IPolicyDenial, PolicyDecision, PolicyRuleId } from '../../common/engine/enginePolicy.js';
import { IAgentRequest, IAgentRules } from './engineAdapter.js';
import { AuditLog, IAuditEntry } from './engineAudit.js';
import { IEngineLog } from './engineLog.js';
import { IEnginePaths } from './enginePaths.js';
import { commandPatterns, findCommandRule, findFileRule, isSameBranch, isSecretFile, RULE_REASONS, secretFilePatterns } from './engineRules.js';

/** Who acts, and where. */
export interface IPolicyContext {
	readonly taskId: number;
	readonly runId?: number;
	readonly actor: IAuditEntry['actor'];
	readonly mode: IAgentRequest['mode'];
	readonly cwd: string;
	readonly defaultBranch: string;
}

/** A push that the engine is about to do. */
export interface IPushFacts {
	readonly taskId: number;
	readonly branch: string;
	readonly defaultBranch: string;
	readonly commit: string;
	/** Every file that the new commits add or change, also if a later one deletes it again. */
	readonly files: readonly string[];
	/** Whether commits that are on the remote would get lost. */
	readonly losesCommits: boolean;
}

const ALLOWED: PolicyDecision = { allowed: true };
/** In milliseconds. An agent that waits for an answer would otherwise wait forever. */
const AUDIT_TIMEOUT = 10_000;
/** How many files an error names. */
const MAX_FILES = 5;

/**
 * Everything that an agent does, every push and every merge goes through here. The rules are fixed until
 * spec 05 lets the user write their own; then they change, and not this class.
 *
 * A decision counts only when it is in the audit log. If it cannot be written, the answer is no.
 */
export class PolicyGate {

	constructor(
		private readonly paths: IEnginePaths,
		private readonly audit: AuditLog,
		private readonly log: IEngineLog,
		private readonly timeout = AUDIT_TIMEOUT,
	) { }

	/** The rules in the form that adapters translate into the settings of their agent. */
	rules(context: Pick<IPolicyContext, 'mode' | 'defaultBranch'>): IAgentRules {
		const { dataDir, runsDir, logFile } = this.paths;
		return {
			mode: context.mode,
			commands: commandPatterns(context.defaultBranch),
			files: [
				...secretFilePatterns().map(pattern => ({ rule: 'secret_files' as const, pattern })),
				...[`${dataDir}/engine*`, `${runsDir}/**`, `${logFile}*`].map(pattern => ({ rule: 'engine_files' as const, pattern })),
			],
		};
	}

	/** The rule that an action breaks, if any. Writes nothing. */
	check(context: IPolicyContext, action: AgentAction): PolicyRuleId | undefined {
		if (context.mode === 'text') {
			return 'no_tools';
		}
		const place = { cwd: context.cwd, defaultBranch: context.defaultBranch, engineFolder: this.paths.dataDir, worktreesFolder: this.paths.worktreesDir };
		switch (action.type) {
			case 'command': return findCommandRule(action.command, place);
			case 'file_read':
			case 'file_write': return findFileRule(action.path, place);
			case 'tool_call': return undefined;
		}
	}

	/** Answers an agent that asks before it does something. Always gives an answer, and never throws. */
	async ask(context: IPolicyContext, action: AgentAction): Promise<PolicyDecision> {
		const { taskId, runId, actor } = context;
		try {
			const rule = this.check(context, action);
			const decision = rule ? deny(rule) : ALLOWED;
			return await this.decide({ taskId, runId, actor, action: 'permission', target: targetOf(action) }, decision, { type: action.type });
		} catch (error) {
			this.log.error(`could not check what ${actor} asked for in task ${taskId}`, error);
			return deny('not_recorded');
		}
	}

	/** Whether the engine may push. Never to the default branch, never by force, never a secret file. */
	push({ taskId, branch, defaultBranch, commit, files, losesCommits }: IPushFacts): Promise<PolicyDecision> {
		const secrets = files.filter(isSecretFile);
		let decision = ALLOWED;
		if (!branch || isSameBranch(branch, defaultBranch)) {
			decision = deny('push_default_branch');
		} else if (losesCommits) {
			decision = deny('force_push', 'The remote branch has commits that this one does not have. Pushing would need force, which is not allowed.');
		} else if (secrets.length) {
			const names = secrets.slice(0, MAX_FILES).join(', ') + (secrets.length > MAX_FILES ? ` and ${secrets.length - MAX_FILES} more` : '');
			decision = deny('secret_files', `The commits contain files that can hold secrets: ${names}. Deleting them in a later commit is not enough, because they stay in the history.`);
		}
		return this.decide({ taskId, actor: 'engine', action: 'push', target: branch }, decision, { commit });
	}

	/** Whether the engine may merge. Always no until the merge rules exist (task 18 of spec 02). */
	merge(taskId: number, pullRequest: number, commit: string): Promise<PolicyDecision> {
		return this.decide({ taskId, actor: 'engine', action: 'merge', target: `#${pullRequest}` }, deny('merge', 'The engine cannot merge yet. A person has to do it.'), { commit });
	}

	private async decide(entry: IAuditEntry, decision: PolicyDecision, detail: Record<string, unknown>): Promise<PolicyDecision> {
		const denial = decision.allowed ? {} : { rule: decision.rule, reason: decision.reason };
		const record = this.audit.record({ ...entry, detail: { ...detail, allowed: decision.allowed, ...denial } }).then(() => true, error => {
			this.log.error(`could not write a decision to the audit log (${entry.action}, task ${entry.taskId})`, error);
			return false;
		});
		const isStored = await raceTimeout(record, this.timeout, () => this.log.error(`the audit log does not answer (${entry.action}, task ${entry.taskId})`));
		return !isStored && decision.allowed ? deny('not_recorded') : decision;
	}
}

function deny(rule: PolicyRuleId, reason = RULE_REASONS[rule]): IPolicyDenial {
	return { allowed: false, rule, reason };
}

/** What an action is about, for the audit log and the user. */
export function targetOf(action: AgentAction): string {
	switch (action.type) {
		case 'command': return action.command;
		case 'file_read':
		case 'file_write': return action.path;
		case 'tool_call': return action.input ? `${action.tool}: ${action.input}` : action.tool;
	}
}
