/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** What the built-in rules forbid (05-3). */
export type PolicyRuleId =
	| 'recursive_delete'
	| 'superuser'
	| 'force_push'
	| 'push_default_branch'
	| 'history_rewrite'
	| 'infrastructure'
	| 'remote_migration'
	| 'publish'
	| 'secret_files'
	/** Agents do not merge. The engine does, when the merge rules allow it. */
	| 'merge'
	/** The engine's own database, log and settings. Whoever changes those can get around every other rule. */
	| 'engine_files'
	/** A `text` run has no tools at all. */
	| 'no_tools'
	/** A command that could not be read, so nobody can say what it does. */
	| 'unreadable'
	/** The audit log could not be written, and nothing may happen without it. */
	| 'not_recorded';

/** Something an agent wants to do, or did. */
export type AgentAction =
	| { readonly type: 'command'; readonly command: string }
	| { readonly type: 'file_read'; readonly path: string }
	| { readonly type: 'file_write'; readonly path: string }
	/** Any other tool. */
	| { readonly type: 'tool_call'; readonly tool: string; readonly input?: string };

export interface IPolicyDenial {
	readonly allowed: false;
	readonly rule: PolicyRuleId;
	/** For the agent and the user: what is forbidden and, where there is one, the way that is allowed. */
	readonly reason: string;
}

export type PolicyDecision = { readonly allowed: true } | IPolicyDenial;
