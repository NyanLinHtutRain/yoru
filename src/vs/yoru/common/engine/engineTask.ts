/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** Every state a task can be in (02-1), in the order a task usually goes through them. */
export const TASK_STATES = [
	/** Depends on a task that is not merged yet. */
	'waiting',
	/** Ready, but no slot is free. */
	'queued',
	/** An agent works on it. */
	'running',
	/** The pull request is open and its checks run. */
	'waiting_ci',
	/** An agent repairs what a check found. */
	'fixing',
	'merging',
	/** The pull request waits for a person. */
	'needs_review',
	'merged',
	'failed',
	'stopped',
] as const;

export type TaskState = typeof TASK_STATES[number];

/** A state, and for a task that failed or was stopped, why. */
export type TaskStatus =
	| { readonly state: Exclude<TaskState, 'failed' | 'stopped'> }
	| { readonly state: 'failed' | 'stopped'; readonly reason: string };
