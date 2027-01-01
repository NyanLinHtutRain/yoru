/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AgentEvent, AgentId, AgentProblem, IAgentCapabilities, IAgentUsage } from '../../common/engine/engineAgent.js';
import { AgentAction, PolicyDecision, PolicyRuleId } from '../../common/engine/enginePolicy.js';

/** One agent program that the engine can drive. There is one adapter for each. */
export interface IAgentAdapter {
	readonly id: AgentId;
	/** @param model `undefined` for the agent's own default */
	capabilities(model: string | undefined): IAgentCapabilities;
	/** Translates the rules into the agent's own settings for one run. */
	permissions(rules: IAgentRules): IAgentPermissions;
	/**
	 * Never throws. Whatever goes wrong, such as a missing program, is in the events.
	 *
	 * Only for `AgentRunner`, which puts the rules around it.
	 */
	start(run: IAgentRun): IAgentSession;
}

/** The rules for one run, for an agent that compares commands and paths with patterns itself. */
export interface IAgentRules {
	/** In `text` mode, forbid every tool. */
	readonly mode: IAgentRequest['mode'];
	/** Commands to forbid. `*` stands for any text. */
	readonly commands: readonly { readonly rule: PolicyRuleId; readonly pattern: string }[];
	/** Files that must be neither read nor written, as glob patterns. */
	readonly files: readonly { readonly rule: PolicyRuleId; readonly pattern: string }[];
}

export interface IAgentPermissions {
	/** The settings files, by name. They go to `settingsDir` of the run. */
	readonly files: Readonly<Record<string, string>>;
	/** Rules that neither these settings nor permission requests can enforce. The user gets to see them. */
	readonly notEnforced: readonly PolicyRuleId[];
}

/** What to run. */
export interface IAgentRequest {
	/**
	 * - `work`: the agent may use its tools in `cwd`.
	 * - `text`: prompt in, text out, without any tool, for reviews and summaries. Give it an empty folder
	 *   as `cwd`, so that it does not pick up instructions from a repo. {@link readAnswer} reads the text.
	 */
	readonly mode: 'work' | 'text';
	/** The task's worktree. */
	readonly cwd: string;
	readonly prompt: string;
	/** `undefined` for the agent's own default. */
	readonly model?: string;
	/** Continue the conversation with this id, from an earlier `session` event. */
	readonly resume?: string;
}

export interface IAgentRun extends IAgentRequest {
	/** The folder with the files of {@link IAgentPermissions}. It is outside the worktree, and deleted after the run. */
	readonly settingsDir: string;
	/**
	 * Answers the agent's permission requests. It always gives an answer, and never throws. An adapter must
	 * pass on every request, because nobody is there to answer one.
	 */
	readonly ask: (action: AgentAction) => Promise<PolicyDecision>;
}

export interface IAgentSession {
	/**
	 * Everything that happens, ending with `done`. It never throws. Read it once; what happened before
	 * someone reads is kept. Reading no further does not stop the agent.
	 */
	readonly events: AsyncIterable<AgentEvent>;
	/**
	 * Ends the agent and every process it started. Afterwards none of them runs any more. Does nothing if
	 * the run is over.
	 * @throws if a process could not be ended
	 */
	stop(): Promise<void>;
	/** Missing when the agent cannot pause. */
	pause?(): Promise<void>;
	resume?(): Promise<void>;
}

export class AgentError extends Error {
	constructor(readonly problem: AgentProblem, message: string) {
		super(message);
	}
}

export interface IAgentAnswer {
	readonly text: string;
	readonly usage: IAgentUsage | undefined;
}

/**
 * Reads a `text` run to its end.
 * @throws {AgentError} if the run did not finish, or finished without an answer. An empty review must
 * not look like a review that found nothing.
 */
export async function readAnswer(events: AsyncIterable<AgentEvent>): Promise<IAgentAnswer> {
	const texts: string[] = [];
	let usage: IAgentUsage | undefined;
	let error: AgentError | undefined;
	let finished = false;
	for await (const event of events) {
		switch (event.type) {
			case 'message':
				texts.push(event.text);
				break;
			case 'usage':
				usage = { tokensIn: event.tokensIn, tokensOut: event.tokensOut, cost: event.cost };
				break;
			case 'error':
				error = new AgentError(event.problem, event.message);
				break;
			case 'done':
				finished = event.outcome === 'finished';
				error ??= new AgentError('other', event.outcome === 'stopped' ? 'The run was stopped.' : 'The agent gave no answer.');
				break;
		}
	}
	const text = texts.join('\n\n').trim();
	if (!finished || !text) {
		throw error ?? new AgentError('other', 'The run ended without a result.');
	}
	return { text, usage };
}
