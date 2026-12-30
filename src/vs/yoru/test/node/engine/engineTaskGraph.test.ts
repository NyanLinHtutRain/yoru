/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { TASK_STATES, TaskState } from '../../../common/engine/engineTask.js';
import { ITaskNode, TaskCycleError, TaskGraph } from '../../../node/engine/engineTaskGraph.js';

function task(id: number, state: TaskState, dependsOn: number[] = [], pullRequest: ITaskNode['pullRequest'] = 'none'): ITaskNode {
	return { id, state, dependsOn, pullRequest };
}

suite('YORU engine task graph', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	function assertGraph(tasks: ITaskNode[], expected: { ready: number[]; blocked: number[] }): void {
		const graph = new TaskGraph(tasks);
		assert.deepStrictEqual({ ready: graph.ready(), blocked: graph.blocked().map(({ id }) => id) }, expected);
	}

	function assertCycle(tasks: ITaskNode[], cycle: number[]): void {
		assert.throws(() => new TaskGraph(tasks), error => {
			assert.ok(error instanceof TaskCycleError);
			assert.deepStrictEqual(error.cycle, cycle);
			return true;
		});
	}

	test('tasks without dependencies are ready, in the order they were given', () => {
		assertGraph([], { ready: [], blocked: [] });
		assertGraph([task(3, 'waiting'), task(1, 'waiting'), task(2, 'waiting')], { ready: [3, 1, 2], blocked: [] });
	});

	test('a chain becomes ready one task at a time', () => {
		assertGraph([task(1, 'waiting'), task(2, 'waiting', [1]), task(3, 'waiting', [2])], { ready: [1], blocked: [] });
		assertGraph([task(1, 'merged'), task(2, 'waiting', [1]), task(3, 'waiting', [2])], { ready: [2], blocked: [] });
		assertGraph([task(1, 'merged'), task(2, 'merged', [1]), task(3, 'waiting', [2])], { ready: [3], blocked: [] });
	});

	test('the end of a diamond waits for both sides', () => {
		const diamond = (left: TaskState, right: TaskState) =>
			[task(4, 'waiting', [2, 3]), task(2, left, [1]), task(3, right, [1]), task(1, 'merged')];
		assertGraph(diamond('waiting', 'waiting'), { ready: [2, 3], blocked: [] });
		assertGraph(diamond('merged', 'running'), { ready: [], blocked: [] });
		assertGraph(diamond('merged', 'merged'), { ready: [4], blocked: [] });
		assertGraph(diamond('merged', 'failed'), { ready: [], blocked: [4] });
	});

	test('only merged makes a dependent ready', () => {
		for (const state of TASK_STATES) {
			assert.deepStrictEqual(new TaskGraph([task(1, state), task(2, 'waiting', [1])]).ready().includes(2), state === 'merged', state);
		}
	});

	test('only waiting tasks are ready or blocked', () => {
		for (const state of TASK_STATES.filter(state => state !== 'waiting')) {
			assertGraph([task(1, 'merged'), task(2, state, [1])], { ready: [], blocked: [] });
			assertGraph([task(1, 'failed'), task(2, state, [1])], { ready: [], blocked: [] });
		}
	});

	test('a dependency that will not be merged blocks its dependents, with the reason', () => {
		const reasonFor = (dependency: ITaskNode) => new TaskGraph([dependency, task(2, 'waiting', [1])]).blocked();
		assert.deepStrictEqual(reasonFor(task(1, 'failed')), [{ id: 2, reason: 'It depends on task 1, which failed without a pull request.' }]);
		assert.deepStrictEqual(reasonFor(task(1, 'stopped')), [{ id: 2, reason: 'It depends on task 1, which was stopped without a pull request.' }]);
		for (const state of ['failed', 'stopped'] as const) {
			assert.deepStrictEqual(reasonFor(task(1, state, [], 'closed')), [{ id: 2, reason: 'It depends on task 1, whose pull request was closed without merging.' }]);
		}
	});

	test('a failed or stopped dependency with an open pull request blocks nothing yet', () => {
		for (const state of ['failed', 'stopped'] as const) {
			assertGraph([task(1, state, [], 'open'), task(2, 'waiting', [1])], { ready: [], blocked: [] });
		}
	});

	test('blocks everything further down the chain, nearest first', () => {
		assert.deepStrictEqual(new TaskGraph([
			task(4, 'waiting', [3]), task(3, 'waiting', [2]), task(2, 'waiting', [1]), task(1, 'failed'), task(5, 'waiting'),
		]).blocked(), [
			{ id: 2, reason: 'It depends on task 1, which failed without a pull request.' },
			{ id: 3, reason: 'It depends on task 2, which was stopped without a pull request.' },
			{ id: 4, reason: 'It depends on task 3, which was stopped without a pull request.' },
		]);
	});

	test('names every dependency that blocks a task, and none that does not', () => {
		assert.deepStrictEqual(new TaskGraph([
			task(1, 'failed'), task(2, 'merged'), task(3, 'stopped', [], 'closed'), task(4, 'running'), task(5, 'waiting', [1, 2, 3, 4]),
		]).blocked(), [
			{ id: 5, reason: 'It depends on task 1, which failed without a pull request, and on task 3, whose pull request was closed without merging.' },
		]);
	});

	test('rejects cycles and names only the tasks in them', () => {
		assertCycle([task(1, 'waiting', [1])], [1, 1]);
		assertCycle([task(1, 'waiting', [2]), task(2, 'waiting', [1])], [1, 2, 1]);
		// 1 leads into the cycle, 5 hangs off it, 6 is a dependency outside it
		assertCycle([
			task(1, 'waiting', [2]), task(2, 'waiting', [3]), task(3, 'waiting', [6, 4]), task(4, 'waiting', [2]), task(5, 'waiting', [4]), task(6, 'waiting'),
		], [2, 3, 4, 2]);
		assert.throws(() => new TaskGraph([task(1, 'waiting', [2]), task(2, 'waiting', [1])]),
			/^Error: These tasks wait for each other, so none of them could start: task 1 -> task 2 -> task 1\.$/);
	});

	test('rejects a dependency that does not exist', () => {
		assert.throws(() => new TaskGraph([task(1, 'waiting', [9])]), /Task 1 depends on task 9, which does not exist/);
	});
});
