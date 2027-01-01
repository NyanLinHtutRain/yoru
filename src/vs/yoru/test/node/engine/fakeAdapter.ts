/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { fileURLToPath } from 'url';
import { hasKey } from '../../../../base/common/types.js';
import { generateUuid } from '../../../../base/common/uuid.js';
import { AgentEvent, AgentId, IAgentCapabilities } from '../../../common/engine/engineAgent.js';
import { PolicyRuleId } from '../../../common/engine/enginePolicy.js';
import { IAgentAdapter, IAgentPermissions, IAgentRules, IAgentRun, IAgentSession } from '../../../node/engine/engineAdapter.js';
import { IAgentProcessOptions, parseJsonObject, startAgentProcess } from '../../../node/engine/engineAgentProcess.js';

/** One thing that the fake agent does. */
export type FakeStep =
	/** Report something, whether it happened or not. */
	| { readonly event: AgentEvent }
	/** Write a file in the worktree, and report it. */
	| { readonly write: string; readonly content?: string }
	/** Run a shell command in the worktree, for example `git commit`, and report it. */
	| { readonly run: string }
	/** Print a line that is not in the agent's format. */
	| { readonly print: string; readonly to?: 'stderr' }
	/** Do nothing until it is stopped. */
	| { readonly hang: true }
	/** End at once with this exit code. Without this step it ends with 0. */
	| { readonly exit: number };

/** What an agent does when the user's quota is used up. */
export const QUOTA_USED_UP: readonly FakeStep[] = [
	{ event: { type: 'error', problem: 'quota', message: 'The quota of the fake agent is used up.' } },
	{ exit: 1 },
];

export interface IFakeAdapterOptions extends IAgentProcessOptions {
	/** To play the part of a real agent. */
	readonly id?: AgentId;
	readonly capabilities?: Partial<IAgentCapabilities>;
	readonly notEnforced?: readonly PolicyRuleId[];
}

/**
 * An agent without a model, for tests. It is a real process that does what its script says, so stopping
 * it and reading its output work as with a real agent.
 */
export class FakeAdapter implements IAgentAdapter {

	readonly id: AgentId;
	/** Every run that was started, the latest one last. */
	readonly runs: IAgentRun[] = [];

	/** @param script What to do, the same in every run or different for each. */
	constructor(private readonly script: readonly FakeStep[] | ((run: IAgentRun) => readonly FakeStep[]), private readonly options: IFakeAdapterOptions = {}) {
		this.id = options.id ?? 'acp:fake';
	}

	capabilities(): IAgentCapabilities {
		return { mcp: true, vision: true, maxContext: undefined, ...this.options.capabilities };
	}

	permissions(rules: IAgentRules): IAgentPermissions {
		return { files: { 'rules.json': JSON.stringify(rules) }, notEnforced: this.options.notEnforced ?? [] };
	}

	start(run: IAgentRun): IAgentSession {
		this.runs.push(run);
		const steps = typeof this.script === 'function' ? this.script(run) : this.script;
		if (run.mode === 'text' && steps.some(step => hasKey(step, { write: true }) || hasKey(step, { run: true }))) {
			throw new Error('The script uses tools in a run that must not have any.');
		}
		const session: FakeStep = { event: { type: 'session', id: run.resume ?? generateUuid() } };
		const program = { name: 'The fake agent', command: process.execPath, install: 'Install Node.', signIn: 'Sign in to it.' };
		const args = [fileURLToPath(new URL('./fakeAgent.js', import.meta.url)), JSON.stringify([session, ...steps])];
		return startAgentProcess(program, { args, cwd: run.cwd, input: run.prompt }, line => [parseJsonObject(line) as unknown as AgentEvent], this.options);
	}
}
