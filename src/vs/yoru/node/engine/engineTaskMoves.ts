/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { TaskState, TaskStatus } from '../../common/engine/engineTask.js';

/**
 * Where a task can go from each state. This is the drawing in `design.md` of spec 02 ("State
 * machine"); change both together.
 */
const MOVES: { readonly [from in TaskState]: readonly TaskState[] } = {
	waiting: ['queued', 'failed', 'stopped'],
	queued: ['running', 'failed', 'stopped'],
	running: ['waiting_ci', 'fixing', 'failed', 'stopped'],
	waiting_ci: ['fixing', 'merging', 'failed', 'stopped'],
	fixing: ['waiting_ci', 'failed', 'stopped'],
	merging: ['merged', 'needs_review', 'failed', 'stopped'],
	needs_review: ['merged', 'failed', 'stopped'],
	merged: [],
	failed: ['waiting'],
	stopped: ['waiting'],
};

export class IllegalTaskMoveError extends Error {
	constructor(readonly from: TaskState, readonly to: TaskState) {
		super(`A task cannot go from '${from}' to '${to}'.`);
	}
}

/** Throws unless a task may go from one state to the other, with a reason where one is needed. */
export function assertTaskMove(from: TaskState, to: TaskStatus): void {
	if (!MOVES[from].includes(to.state)) {
		throw new IllegalTaskMoveError(from, to.state);
	}
	if ((to.state === 'failed' || to.state === 'stopped') && !to.reason.trim()) {
		throw new Error(`A task cannot go to '${to.state}' without a reason.`);
	}
}
