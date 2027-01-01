/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AgentId } from './engineAgent.js';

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

/** What a client gives to add a task. */
export interface INewTask {
	/** An absolute path in the git repository to work in. */
	readonly repo: string;
	readonly title: string;
	/** What the agent has to do. */
	readonly prompt: string;
	/** The first part of the branch name: feat, fix, ... */
	readonly type: string;
	/** The tasks whose pull requests must be merged before this one starts. */
	readonly dependsOn?: readonly number[];
	/** Tasks with the same batch name belong together. */
	readonly batch?: string;
	readonly specRef?: string;
	/** The task's id in the user's issue tracker. */
	readonly trackerRef?: string;
	/** `undefined` lets the engine choose. */
	readonly agent?: AgentId;
	/** `undefined` for the agent's own default. */
	readonly model?: string;
}

/** A task as clients see it. Without its prompt, which can be long. */
export interface ITask extends Omit<INewTask, 'prompt' | 'dependsOn'> {
	readonly id: number;
	/** The main folder of the repository. */
	readonly repo: string;
	readonly dependsOn: readonly number[];
	readonly state: TaskState;
	/** Why it failed or was stopped. */
	readonly reason?: string;
	/** Its agent is paused. The state stays `running`, and the task keeps its slot. */
	readonly paused: boolean;
	readonly branch?: string;
	readonly worktree?: string;
	readonly pullRequest?: number;
	/** ISO 8601 */
	readonly createdAt: string;
}
