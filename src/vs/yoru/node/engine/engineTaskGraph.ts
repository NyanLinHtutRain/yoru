/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { TaskState } from '../../common/engine/engineTask.js';

/** What the graph needs to know about a task. */
export interface ITaskNode {
	readonly id: number;
	readonly state: TaskState;
	/** `closed` means closed without merging. */
	readonly pullRequest: 'none' | 'open' | 'closed';
	/** The ids of the tasks that must be merged before this one starts. */
	readonly dependsOn: readonly number[];
}

export interface IBlockedTask {
	readonly id: number;
	/** Why it can never start, for the user. */
	readonly reason: string;
}

export class TaskCycleError extends Error {
	/** @param cycle Each task depends on the next one. The last is the first again. */
	constructor(readonly cycle: readonly number[]) {
		super(`These tasks wait for each other, so none of them could start: ${cycle.map(id => `task ${id}`).join(' -> ')}.`);
	}
}

/**
 * Which tasks wait for which. It is a picture of one moment: make a new one when a task changed.
 */
export class TaskGraph {
	private readonly tasks: ReadonlyMap<number, ITaskNode>;
	/** Every task after all the tasks it depends on. */
	private readonly dependenciesFirst: readonly ITaskNode[];

	/**
	 * @param tasks Must include every task that another one depends on.
	 * @throws {TaskCycleError} if tasks depend on each other in a circle.
	 */
	constructor(tasks: readonly ITaskNode[]) {
		this.tasks = new Map(tasks.map(task => [task.id, task]));
		this.dependenciesFirst = this.sort();
	}

	/** The waiting tasks that can start, because everything they depend on is merged. */
	ready(): number[] {
		return [...this.tasks.values()]
			.filter(task => task.state === 'waiting' && task.dependsOn.every(id => this.tasks.get(id)!.state === 'merged'))
			.map(task => task.id);
	}

	/**
	 * The waiting tasks that can never start, because something they depend on will not be merged.
	 * This includes the tasks that depend on those, so stopping all of them leaves nothing behind.
	 *
	 * A task that failed or was stopped while its pull request is still open blocks nothing yet: a
	 * person can still finish and merge that pull request.
	 */
	blocked(): IBlockedTask[] {
		const result: IBlockedTask[] = [];
		const dead = new Map<number, string>();
		for (const task of this.dependenciesFirst) {
			let state = task.state;
			if (state === 'waiting') {
				const causes = task.dependsOn.flatMap(id => dead.get(id) ?? []);
				if (causes.length) {
					result.push({ id: task.id, reason: `It depends on ${causes.join(', and on ')}.` });
					state = 'stopped';
				}
			}
			if ((state === 'failed' || state === 'stopped') && task.pullRequest !== 'open') {
				dead.set(task.id, `task ${task.id}, ${task.pullRequest === 'closed'
					? 'whose pull request was closed without merging'
					: `which ${state === 'failed' ? 'failed' : 'was stopped'} without a pull request`}`);
			}
		}
		return result;
	}

	private sort(): ITaskNode[] {
		const sorted = new Set<ITaskNode>();
		const path = new Set<number>();
		const visit = (task: ITaskNode) => {
			if (sorted.has(task)) {
				return;
			}
			if (path.has(task.id)) {
				const ids = [...path];
				throw new TaskCycleError([...ids.slice(ids.indexOf(task.id)), task.id]);
			}
			path.add(task.id);
			for (const id of task.dependsOn) {
				const dependency = this.tasks.get(id);
				if (!dependency) {
					throw new Error(`Task ${task.id} depends on task ${id}, which does not exist.`);
				}
				visit(dependency);
			}
			path.delete(task.id);
			sorted.add(task);
		};
		this.tasks.forEach(visit);
		return [...sorted];
	}
}
