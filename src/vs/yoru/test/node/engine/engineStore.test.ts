/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import { join } from '../../../../base/common/path.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { EngineDatabase } from '../../../node/engine/engineDatabase.js';
import { IEngineLog } from '../../../node/engine/engineLog.js';
import { ENGINE_SCHEMA } from '../../../node/engine/engineSchema.js';
import { EngineStoreTooNewError, openEngineStore } from '../../../node/engine/engineStore.js';

/** What step 2 and 3 of a schema can look like: a new column, then a table that is replaced. */
const EXAMPLE_SCHEMA = [
	`CREATE TABLE parents (id INTEGER PRIMARY KEY, name TEXT) STRICT;
	CREATE TABLE children (id INTEGER PRIMARY KEY, parent_id INTEGER NOT NULL REFERENCES parents (id)) STRICT;`,
	`ALTER TABLE parents ADD COLUMN age INTEGER;`,
	`CREATE TABLE new_parents (id INTEGER PRIMARY KEY, name TEXT NOT NULL, age INTEGER) STRICT;
	INSERT INTO new_parents SELECT id, coalesce(name, ''), age FROM parents;
	DROP TABLE parents;
	ALTER TABLE new_parents RENAME TO parents;`,
];

const NOW = '2026-01-01T00:00:00.000Z';

suite('YORU engine store', function () {
	ensureNoDisposablesAreLeakedInTestSuite();
	this.timeout(30_000);

	let folder: string;
	let file: string;
	let opened: EngineDatabase[];
	let logged: string[];
	const log: IEngineLog = {
		info: message => logged.push(message),
		warn: message => logged.push(message),
		error: message => logged.push(message),
	};

	setup(async () => {
		folder = await fs.promises.mkdtemp(join(os.tmpdir(), 'yoru-store-'));
		file = join(folder, 'engine.db');
		opened = [];
		logged = [];
	});

	teardown(async () => {
		await Promise.all(opened.map(database => database.close().catch(() => { /* closed by the test */ })));
		await fs.promises.rm(folder, { recursive: true, force: true });
	});

	async function open(schema?: readonly string[], path = file): Promise<EngineDatabase> {
		const database = await openEngineStore(path, log, schema);
		opened.push(database);
		return database;
	}

	async function versionOf(database: EngineDatabase): Promise<number> {
		return (await database.get<{ user_version: number }>('PRAGMA user_version'))!.user_version;
	}

	async function structure(database: EngineDatabase): Promise<unknown[]> {
		const tables = await database.all<{ name: string }>(`SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name`);
		const columns = await Promise.all(tables.map(table => database.all(`PRAGMA table_xinfo(${table.name})`)));
		const others = await database.all(`SELECT type, name, tbl_name, sql FROM sqlite_schema WHERE type <> 'table' ORDER BY name`);
		return JSON.parse(JSON.stringify([tables, columns, others]));
	}

	async function addTask(database: EngineDatabase): Promise<number> {
		await database.run(`INSERT OR IGNORE INTO repos (id, path, default_branch) VALUES (1, '/repo', 'main')`);
		return (await database.run(`INSERT INTO tasks (repo_id, title, prompt, type, state, created_at) VALUES (1, 'T', 'P', 'feat', 'queued', ?)`, NOW)).lastId;
	}

	test('creates the tables of the design', async () => {
		const database = await open();
		const tables = await database.all<{ name: string }>(`SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`);
		const columns: Record<string, string> = {};
		for (const { name } of tables) {
			columns[name] = (await database.all<{ name: string }>(`PRAGMA table_info(${name})`)).map(column => column.name).join(' ');
		}
		assert.deepStrictEqual(columns, {
			audit: 'id ts task_id run_id actor action target detail',
			batches: 'id name created_at summary_path',
			events: 'seq run_id ts type payload task_id',
			locks: 'name holder_run_id since',
			repos: 'id path remote default_branch policy_ref',
			runs: 'id task_id kind agent model profile_ref session_id started_at ended_at exit tokens_in tokens_out cost',
			task_deps: 'task_id depends_on_task_id',
			tasks: 'id repo_id batch_id spec_ref tracker_ref title prompt type agent_hint model_hint state stop_reason branch worktree pr_number head_sha created_at resume_run_id',
		});
		assert.strictEqual(await versionOf(database), ENGINE_SCHEMA.length);
		assert.deepStrictEqual(logged, [`engine database created (version ${ENGINE_SCHEMA.length})`]);
	});

	test('only the user can read the files, and commits survive a power cut', async () => {
		const database = await open();
		await addTask(database);
		for (const name of await fs.promises.readdir(folder)) {
			assert.strictEqual((await fs.promises.stat(join(folder, name))).mode & 0o777, 0o600, name);
		}
		const settings = await Promise.all(['journal_mode', 'synchronous', 'foreign_keys'].map(name => database.get<Record<string, unknown>>(`PRAGMA ${name}`)));
		assert.deepStrictEqual(settings.map(row => Object.values(row!)[0]), ['wal', 2 /* FULL */, 1]);
	});

	test('opening it again changes nothing and makes no backup', async () => {
		const first = await open();
		await addTask(first);
		await first.close();

		const second = await open();
		assert.strictEqual((await second.all('SELECT * FROM tasks')).length, 1);
		assert.strictEqual(logged.length, 1);
		assert.deepStrictEqual((await fs.promises.readdir(folder)).filter(name => name.includes('backup')), []);
	});

	for (const [name, schema] of [['engine', ENGINE_SCHEMA], ['example', EXAMPLE_SCHEMA]] as const) {
		for (let version = 0; version < schema.length; version++) {
			test(`${name} schema: version ${version} becomes the same as a new database`, async () => {
				const old = await open(schema.slice(0, version));
				assert.strictEqual(await versionOf(old), version);
				const oldStructure = await structure(old);
				await old.close();

				const upgraded = await open(schema);
				const fresh = await open(schema, join(folder, 'fresh.db'));
				assert.deepStrictEqual(await structure(upgraded), await structure(fresh));
				assert.strictEqual(await versionOf(upgraded), schema.length);

				const backup = `${file}.v${version}.backup`;
				assert.strictEqual(fs.existsSync(backup), version > 0);
				if (version > 0) {
					const kept = await open(schema.slice(0, version), backup);
					assert.deepStrictEqual(await structure(kept), oldStructure);
				}
			});
		}
	}

	test('an upgrade keeps the rows, and the backup has them as they were', async () => {
		const old = await open(EXAMPLE_SCHEMA.slice(0, 1));
		await old.exec(`INSERT INTO parents VALUES (1, 'Ann'), (2, NULL); INSERT INTO children VALUES (1, 2);`);
		await old.close();

		const upgraded = await open(EXAMPLE_SCHEMA);
		assert.deepStrictEqual((await upgraded.all<object>('SELECT * FROM parents')).map(row => ({ ...row })), [{ id: 1, name: 'Ann', age: null }, { id: 2, name: '', age: null }]);
		await assert.rejects(upgraded.run('DELETE FROM parents WHERE id = 2'), /FOREIGN KEY/); // the child still points to it

		const backup = `${file}.v1.backup`;
		assert.strictEqual((await fs.promises.stat(backup)).mode & 0o777, 0o600);
		assert.strictEqual(logged.at(-1), `engine database upgraded from version 1 to 3; the old one is ${backup}`);
		const kept = await open(EXAMPLE_SCHEMA.slice(0, 1), backup);
		assert.deepStrictEqual((await kept.all<object>('SELECT * FROM parents')).map(row => ({ ...row })), [{ id: 1, name: 'Ann' }, { id: 2, name: null }]);
	});

	test('the backup has what only the write-ahead log holds, as after a crash', async () => {
		const old = await open(EXAMPLE_SCHEMA.slice(0, 1));
		await old.exec(`INSERT INTO parents VALUES (1, 'Ann')`);
		const crashed = join(folder, 'crashed.db');
		await fs.promises.copyFile(file, crashed); // while it is open, so the row is only in the log
		await fs.promises.copyFile(`${file}-wal`, `${crashed}-wal`);

		await open(EXAMPLE_SCHEMA, crashed);
		const kept = await open(EXAMPLE_SCHEMA.slice(0, 1), `${crashed}.v1.backup`);
		assert.strictEqual((await kept.all('SELECT * FROM parents')).length, 1);
	});

	for (const [problem, step, message] of [
		['a step fails', 'CREATE TABLE extra (id INTEGER); INSERT INTO missing VALUES (1);', /no such table: missing/],
		['a step breaks a reference', 'DELETE FROM parents', /left 1 broken references, the first from children to parents/],
	] as const) {
		test(`when ${problem}, the database stays as it was and a repaired upgrade works`, async () => {
			const old = await open(EXAMPLE_SCHEMA.slice(0, 1));
			await old.exec(`INSERT INTO parents VALUES (1, 'Ann'); INSERT INTO children VALUES (1, 1);`);
			const before = await structure(old);
			await old.close();

			await assert.rejects(open([EXAMPLE_SCHEMA[0], EXAMPLE_SCHEMA[1], step]), message);
			await assert.rejects(open([EXAMPLE_SCHEMA[0], EXAMPLE_SCHEMA[1], step]), message); // the backup of the first try is no obstacle
			const unchanged = await open(EXAMPLE_SCHEMA.slice(0, 1));
			assert.deepStrictEqual(await structure(unchanged), before);
			assert.strictEqual((await unchanged.all('SELECT * FROM parents')).length, 1);
			await unchanged.close();

			assert.strictEqual(await versionOf(await open(EXAMPLE_SCHEMA)), 3);
		});
	}

	test('refuses a database from a newer engine and leaves it alone', async () => {
		const newer = await open(EXAMPLE_SCHEMA);
		await newer.exec(`INSERT INTO parents VALUES (1, 'Ann', 5)`);
		await newer.close();
		const before = await fs.promises.readFile(file);

		await assert.rejects(open(EXAMPLE_SCHEMA.slice(0, 2)), error => error instanceof EngineStoreTooNewError
			&& error.message.includes('version 3; this YORU knows versions up to 2'));
		assert.deepStrictEqual(await fs.promises.readFile(file), before);
		assert.deepStrictEqual(await fs.promises.readdir(folder), ['engine.db']);
	});

	test('refuses a file that is not a database and leaves it alone', async () => {
		const content = 'not a database, but perhaps something the user needs\n'.repeat(100);
		await fs.promises.writeFile(file, content);
		await assert.rejects(open(), (error: Error) => error.message.startsWith(`Cannot open the engine database ${file}: `) && error.message.includes('not a database'));
		assert.strictEqual(await fs.promises.readFile(file, 'utf8'), content);
	});

	test('after a kill in the middle of a write, every commit is there and nothing of the open transaction', async () => {
		// Larger than SQLite's cache, so that part of the open transaction has already reached the disk.
		const child = spawn(process.execPath, ['--input-type=module', '-e', `
			const { openEngineStore } = await import(${JSON.stringify(new URL('../../../node/engine/engineStore.js', import.meta.url).href)});
			const log = { info() { }, warn() { }, error() { } };
			const database = await openEngineStore(${JSON.stringify(file)}, log);
			const insert = (to, type) => to.run('INSERT INTO events (ts, type, payload) VALUES (?, ?, ?)', '${NOW}', type, JSON.stringify('x'.repeat(100_000)));
			for (let i = 0; i < 5; i++) {
				await insert(database, 'committed');
			}
			await database.transaction(async transaction => {
				for (let i = 0; i < 100; i++) {
					await insert(transaction, 'open');
				}
				process.stdout.write('writing');
				await new Promise(resolve => setTimeout(resolve, 60_000));
			});
		`], { stdio: ['ignore', 'pipe', 'inherit'] });
		const exited = new Promise(resolve => child.on('close', (_, signal) => resolve(signal)));
		await Promise.race([new Promise(resolve => child.stdout.once('data', resolve)), exited]);
		child.kill('SIGKILL');
		assert.strictEqual(await exited, 'SIGKILL');
		assert.ok((await fs.promises.stat(`${file}-wal`)).size > 5_000_000, 'the open transaction reached the disk');

		const database = await open();
		assert.deepStrictEqual({ ...await database.get<object>('SELECT count(*) AS count, min(type) AS first, max(type) AS last FROM events') }, { count: 5, first: 'committed', last: 'committed' });
		assert.deepStrictEqual({ ...await database.get<object>('PRAGMA integrity_check') }, { integrity_check: 'ok' });
	});

	test('the audit log can only grow', async () => {
		const database = await open();
		const add = `INTO audit (id, ts, actor, action, detail) VALUES (?, '${NOW}', 'engine', 'merge', ?)`;
		await database.run(`INSERT ${add}`, null, 'first');
		await database.run(`INSERT ${add}`, null, 'second');
		for (const sql of [
			`UPDATE audit SET detail = 'changed'`,
			'DELETE FROM audit',
			`INSERT OR REPLACE ${add.replace('?', '1').replace('?', `'changed'`)}`,
			`${`INSERT ${add}`.replace('?', '1').replace('?', `'changed'`)} ON CONFLICT DO UPDATE SET detail = 'changed'`,
		]) {
			await assert.rejects(database.run(sql), /audit is append-only/, sql);
		}
		const rows = await database.all<{ id: number; detail: string }>('SELECT id, detail FROM audit ORDER BY id');
		assert.deepStrictEqual(rows.map(row => ({ ...row })), [{ id: 1, detail: 'first' }, { id: 2, detail: 'second' }]);
	});

	test('refuses rows that make no sense', async () => {
		const database = await open();
		const task = await addTask(database);
		for (const [sql, message] of [
			[`UPDATE tasks SET state = 'done'`, /CHECK/],
			[`UPDATE tasks SET state = 'stopped'`, /CHECK/], // no reason
			[`UPDATE tasks SET repo_id = 99`, /FOREIGN KEY/],
			[`UPDATE tasks SET pr_number = 'twelve'`, /cannot store TEXT/],
			[`INSERT INTO task_deps VALUES (${task}, ${task})`, /CHECK/],
			[`INSERT INTO task_deps VALUES (${task}, 99)`, /FOREIGN KEY/],
			[`INSERT INTO events (ts, type, payload) VALUES ('${NOW}', 't', '{')`, /CHECK/],
			[`DELETE FROM repos`, /FOREIGN KEY/],
		] as const) {
			await assert.rejects(database.run(sql), message, sql);
		}
		await database.run(`UPDATE tasks SET state = 'stopped', stop_reason = 'by the user'`);
	});

	test('an id is never used twice', async () => {
		const database = await open();
		const first = await addTask(database);
		await database.run('DELETE FROM tasks');
		assert.strictEqual(await addTask(database), first + 1);
	});
});
