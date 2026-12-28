/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import { DeferredPromise } from '../../../../base/common/async.js';
import { join } from '../../../../base/common/path.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { EngineDatabase, ISqlAccess } from '../../../node/engine/engineDatabase.js';

suite('YORU engine database', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	let folder: string;
	let database: EngineDatabase;

	setup(async () => {
		folder = await fs.promises.mkdtemp(join(os.tmpdir(), 'yoru-database-'));
		database = await EngineDatabase.open(join(folder, 'test.db'));
		await database.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT UNIQUE)');
	});

	teardown(async () => {
		await database.close().catch(() => { /* closed by the test */ });
		await fs.promises.rm(folder, { recursive: true, force: true });
	});

	async function names(): Promise<string[]> {
		return (await database.all<{ name: string }>('SELECT name FROM t ORDER BY id')).map(row => row.name);
	}

	test('runs statements and returns rows', async () => {
		assert.deepStrictEqual(await database.run('INSERT INTO t (name) VALUES (?), (?)', 'a', 'b'), { changes: 2, lastId: 2 });
		assert.deepStrictEqual({ ...await database.get<object>('SELECT * FROM t WHERE name = ?', 'b') }, { id: 2, name: 'b' });
		assert.strictEqual(await database.get('SELECT * FROM t WHERE name = ?', 'c'), undefined);
		assert.deepStrictEqual(await names(), ['a', 'b']);
		await assert.rejects(database.run('INSERT INTO t (name) VALUES (?)', 'a'), { code: 'SQLITE_CONSTRAINT_UNIQUE' });
	});

	test('a transaction that throws leaves nothing behind, and the next one works', async () => {
		await assert.rejects(database.transaction(async transaction => {
			await transaction.run('INSERT INTO t (name) VALUES (?)', 'a');
			throw new Error('changed my mind');
		}), /changed my mind/);
		assert.deepStrictEqual(await names(), []);

		assert.strictEqual(await database.transaction(async transaction => (await transaction.run('INSERT INTO t (name) VALUES (?)', 'b')).lastId), 1);
		assert.deepStrictEqual(await names(), ['b']);
	});

	test('reports the first error when SQLite has already ended the transaction itself', async () => {
		await database.run('INSERT INTO t (name) VALUES (?)', 'a');
		await assert.rejects(database.transaction(async transaction => {
			await transaction.run('INSERT OR ROLLBACK INTO t (name) VALUES (?)', 'a');
		}), { code: 'SQLITE_CONSTRAINT_UNIQUE' });
		assert.deepStrictEqual(await names(), ['a']);
	});

	test('a statement from elsewhere waits for the open transaction and is not undone with it', async () => {
		const inside = new DeferredPromise<void>();
		const goOn = new DeferredPromise<void>();
		const transaction = database.transaction(async transaction => {
			await transaction.run('INSERT INTO t (name) VALUES (?)', 'inside');
			await inside.complete();
			await goOn.p;
			throw new Error('undo');
		});
		await inside.p;
		const elsewhere = database.run('INSERT INTO t (name) VALUES (?)', 'elsewhere');
		await goOn.complete();

		await assert.rejects(transaction, /undo/);
		await elsewhere;
		assert.deepStrictEqual(await names(), ['elsewhere']);
	});

	test('using the database inside its own transaction is an error, not a deadlock', async () => {
		await assert.rejects(database.transaction(() => database.run('INSERT INTO t (name) VALUES (?)', 'a')), /use it instead of the database/);
		await assert.rejects(database.transaction(() => database.transaction(async () => { })), /use it instead of the database/);
		assert.deepStrictEqual(await names(), []);
	});

	test('a transaction cannot be used after its end, but the database can, also by work started inside', async () => {
		const ended = new DeferredPromise<void>();
		let kept: ISqlAccess | undefined;
		let later: Promise<unknown> | undefined;
		await database.transaction(async transaction => {
			kept = transaction;
			later = ended.p.then(() => database.run('INSERT INTO t (name) VALUES (?)', 'later'));
		});
		await assert.rejects(kept!.run('INSERT INTO t (name) VALUES (?)', 'late'), /already ended/);
		await ended.complete();
		await later;
		assert.deepStrictEqual(await names(), ['later']);
	});

	test('close waits for everything asked for before', async () => {
		const writes = Array.from({ length: 20 }, (_, i) => database.run('INSERT INTO t (name) VALUES (?)', `${i}`));
		await database.close();
		await Promise.all(writes);

		database = await EngineDatabase.open(join(folder, 'test.db'));
		assert.strictEqual((await names()).length, 20);
	});
});
