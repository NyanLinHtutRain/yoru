/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Which agent, and so which adapter. Agents that speak ACP need no adapter of their own. */
export type AgentId = 'yoru' | 'agy' | 'claude' | 'opencode' | 'codex' | 'kiro' | `acp:${string}`;

/** What an agent can do with a certain model. The router skips the ones that lack what a task needs (02-4). */
export interface IAgentCapabilities {
	/** Can use MCP servers. */
	readonly mcp: boolean;
	/** Can look at images. */
	readonly vision: boolean;
	/** In tokens. `undefined` when it is not known. */
	readonly maxContext: number | undefined;
}

/** What went wrong, as far as the engine must act on it. */
export type AgentProblem =
	| 'not_installed'
	| 'signed_out'
	/** The user's quota with this agent is used up. Another agent can still do the work. */
	| 'quota'
	| 'other';

/** Totals of the run so far, not what was added since the last event. */
export interface IAgentUsage {
	readonly tokensIn: number;
	readonly tokensOut: number;
	/** In US dollars, if the agent reports it. */
	readonly cost?: number;
}

export interface IAgentDone {
	readonly type: 'done';
	readonly outcome: 'finished' | 'failed' | 'stopped';
	/** An exit code, a signal, or the agent's own word for it. Missing when the agent never started. */
	readonly exit?: string;
}

/** What happens in a run, in the same words for every agent. */
export type AgentEvent =
	/** The agent's own id for the conversation, to resume it later. */
	| { readonly type: 'session'; readonly id: string }
	/** Something the agent said, complete. */
	| { readonly type: 'message'; readonly text: string }
	/** A tool that is none of the three below. */
	| { readonly type: 'tool_call'; readonly tool: string; readonly input?: string }
	| { readonly type: 'file_read'; readonly path: string }
	| { readonly type: 'file_write'; readonly path: string }
	| { readonly type: 'command'; readonly command: string; readonly exitCode?: number }
	| { readonly type: 'usage' } & IAgentUsage
	/** A line that is not in the agent's format, such as a warning. Nothing an agent prints gets lost. */
	| { readonly type: 'output'; readonly text: string }
	/** Says what to do about it, where that is known. The run may go on; only `done` ends it. */
	| { readonly type: 'error'; readonly problem: AgentProblem; readonly message: string }
	/** Always the last event, and there is always one. */
	| IAgentDone;
