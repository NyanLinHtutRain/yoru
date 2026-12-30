/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { collectRun, findOrphans, IProcess, parseProcesses } from '../../../node/engine/engineProcessTree.js';

/** With made-up processes, so that a mistake ends nothing real. `engineAgentProcess.test.ts` has the real ones. */
suite('YORU engine process tree', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	function process(pid: number, parent: number, group: number, rest: Partial<IProcess> = {}): IProcess {
		return { pid, parent, group, age: 0, isMarked: false, ...rest };
	}

	const ENGINE = process(50, 1, 50, { age: 1000 });
	const TERMINAL = process(60, 1, 60, { age: 1000 });

	test('reads the list of processes', () => {
		const output = [
			'  100    50   100       00:07 Ss   node agent.js YORU_AGENT_RUN=one PATH=/bin',
			'  101   100   100    01:02:03 S+   node agent.js YORU_AGENT_RUN=two',
			'  102     1   102 02-00:00:01 S    /bin/bash',
			'  103   100   100       00:01 Z    (node)',
			'',
		].join('\n');
		assert.deepStrictEqual(parseProcesses(output, 'one'), [
			process(100, 50, 100, { age: 7, isMarked: true }),
			process(101, 100, 100, { age: 3723 }),
			process(102, 1, 102, { age: 172801 }),
		]);
	});

	test('a run is found by parent, by group and by id, in any order', () => {
		const groups = new Set([100]);
		const run = [
			process(105, 104, 104), // child of a shell in a group of its own
			process(104, 100, 104),
			process(100, 50, 100),
			process(106, 1, 100), // lost its parent
			process(108, 1, 107, { isMarked: true }), // lost its parent and its group's leader
			process(109, 1, 107), // like 108, but its environment is hidden
		];
		assert.deepStrictEqual(collectRun([ENGINE, TERMINAL, ...run, process(61, 60, 61)], groups).sort(), [100, 104, 105, 106, 108, 109]);
		assert.deepStrictEqual([...groups].sort(), [100, 104, 107]);
	});

	test('a group is remembered when the processes that led to it are gone', () => {
		const groups = new Set([100]);
		collectRun([process(100, 50, 100), process(104, 100, 104), process(105, 104, 104)], groups);
		assert.deepStrictEqual(collectRun([ENGINE, process(105, 1, 104)], groups), [105]);
	});

	test('nothing is found when the run is over', () => {
		assert.deepStrictEqual(collectRun([ENGINE, TERMINAL, process(61, 60, 61)], new Set([100])), []);
	});

	test('only young processes without parent and group leader are possible orphans', () => {
		const processes = [
			ENGINE, TERMINAL,
			process(110, 1, 109, { age: 10 }),
			process(111, 1, 109, { age: 11 }), // rounding
			process(112, 1, 109, { age: 12 }), // older than the run
			process(113, 1, 113, { age: 5 }), // leads its group, as apps and services do
			process(114, 1, 60, { age: 5 }), // the leader of its group still runs
			process(115, 60, 109, { age: 5 }), // has a parent
			process(116, 1, 109, { age: 5 }), // known already
		];
		assert.deepStrictEqual(findOrphans(processes, [116], 10).map(({ pid }) => pid), [110, 111]);
	});
});
