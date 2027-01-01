/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { TASK_STATES, TaskState, TaskStatus } from '../../../common/engine/engineTask.js';
import { ENGINE_SCHEMA } from '../../../node/engine/engineSchema.js';
import { assertTaskMove, IllegalTaskMoveError } from '../../../node/engine/engineTaskMoves.js';

/** The drawing in `design.md`, written out again on purpose. */
const ALLOWED = [
	'waiting -> queued', 'waiting -> failed', 'waiting -> stopped',
	'queued -> running', 'queued -> failed', 'queued -> stopped',
	'running -> waiting_ci', 'running -> fixing', 'running -> failed', 'running -> stopped',
	'waiting_ci -> fixing', 'waiting_ci -> merging', 'waiting_ci -> failed', 'waiting_ci -> stopped',
	'fixing -> waiting_ci', 'fixing -> failed', 'fixing -> stopped',
	'merging -> merged', 'merging -> needs_review', 'merging -> failed', 'merging -> stopped',
	'needs_review -> merged', 'needs_review -> failed', 'needs_review -> stopped',
	'failed -> waiting', 'stopped -> waiting',
];

function status(state: TaskState, reason = 'because'): TaskStatus {
	return state === 'failed' || state === 'stopped' ? { state, reason } : { state };
}

suite('YORU engine task moves', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	test('allows the moves in the drawing and refuses every other one', () => {
		const allowed: string[] = [];
		for (const from of TASK_STATES) {
			for (const to of TASK_STATES) {
				try {
					assertTaskMove(from, status(to));
					allowed.push(`${from} -> ${to}`);
				} catch (error) {
					assert.ok(error instanceof IllegalTaskMoveError);
					assert.strictEqual(error.message, `A task cannot go from '${from}' to '${to}'.`);
				}
			}
		}
		assert.deepStrictEqual(allowed.sort(), [...ALLOWED].sort());
	});

	test('failed and stopped need a reason', () => {
		for (const state of ['failed', 'stopped'] as const) {
			for (const reason of ['', ' \n']) {
				assert.throws(() => assertTaskMove('running', status(state, reason)), new RegExp(`'${state}' without a reason`));
			}
		}
	});

	test('the database knows the same states', () => {
		const list = /CHECK \(state IN \(([^)]*)\)\)/.exec(ENGINE_SCHEMA.join('\n'))![1];
		assert.deepStrictEqual([...list.matchAll(/'(\w+)'/g)].map(match => match[1]), [...TASK_STATES]);
	});
});
