/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { EngineEvents } from '../../../node/engine/engineEvents.js';

suite('YORU engine events', () => {
	const store = ensureNoDisposablesAreLeakedInTestSuite();

	test('numbers events from 1 and keeps them as JSON', () => {
		const events = store.add(new EngineEvents());
		const { streamId } = events.cursor;
		assert.deepStrictEqual(events.cursor, { streamId, seq: 0 });

		events.append('engine.started', { pid: 7 });
		events.append('engine.stopping', { reason: 'test' });

		assert.deepStrictEqual(events.cursor, { streamId, seq: 2 });
		const { ts, ...first } = JSON.parse(events.get(1)!);
		assert.deepStrictEqual(first, { seq: 1, type: 'engine.started', payload: { pid: 7 } });
		assert.ok(!isNaN(Date.parse(ts)));
		assert.strictEqual(events.get(3), undefined);
	});

	test('drops the oldest events above the size limit and says which places are still readable', () => {
		const events = store.add(new EngineEvents(1_000));
		const { streamId } = events.cursor;
		for (let i = 0; i < 10; i++) {
			events.append('engine.stopping', { reason: 'x'.repeat(200) });
		}
		const kept = Array.from({ length: 10 }, (_, i) => i + 1).filter(seq => events.get(seq) !== undefined);
		assert.deepStrictEqual(kept, [8, 9, 10]);
		assert.deepStrictEqual([0, 6, 7, 10, 11].map(seq => events.canReadAfter({ streamId, seq })), [false, false, true, true, false]);
		assert.strictEqual(events.canReadAfter({ streamId: 'other', seq: 8 }), false);
	});

	test('keeps the newest event even when it is above the limit alone', () => {
		const events = store.add(new EngineEvents(10));
		events.append('engine.started', { pid: 1 });
		events.append('engine.started', { pid: 2 });
		assert.deepStrictEqual([events.get(1), JSON.parse(events.get(2)!).payload], [undefined, { pid: 2 }]);
	});
});
