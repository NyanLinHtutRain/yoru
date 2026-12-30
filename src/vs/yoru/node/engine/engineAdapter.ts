/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AgentEvent, AgentId, AgentProblem, IAgentCapabilities, IAgentUsage } from '../../common/engine/engineAgent.js';

/** One agent program that the engine can drive. There is one adapter for each. */
export interface IAgentAdapter {
	readonly id: AgentId;
	/** @param model `undefined` for the agent's own default */
	capabilities(model: string | undefined): IAgentCapabilities;
	/** Never throws. Whatever goes wrong, such as a missing program, is in the events. */
	start(run: IAgentRun): IAgentSession;
}

export interface IAgentRun {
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
