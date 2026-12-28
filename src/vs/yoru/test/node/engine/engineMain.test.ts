/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { ChildProcess, spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import { fileURLToPath } from 'url';
import { Event } from '../../../../base/common/event.js';
import { dirname, join } from '../../../../base/common/path.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { getDefaultEngineDataDir, getEnginePaths, IEnginePaths } from '../../../node/engine/enginePaths.js';
import { IEngineEvent } from '../../../common/engine/engineProtocol.js';
import { EngineClient } from '../../../node/engine/engineClient.js';
import { EngineDatabase } from '../../../node/engine/engineDatabase.js';
import { readEngineInfo } from '../../../node/engine/engineProcess.js';

const outRoot = join(dirname(fileURLToPath(import.meta.url)), '../../../../..');

interface IEngineRun {
	readonly child: ChildProcess;
	/** Resolves with true when the engine says it started, false when it exits before that. */
	readonly started: Promise<boolean>;
	readonly exited: Promise<{ code: number | null; signal: NodeJS.Signals | null; stderr: string }>;
}

suite('YORU engine process', function () {
	const store = ensureNoDisposablesAreLeakedInTestSuite();
	this.timeout(30_000);

	let home: string;
	let dataDir: string;
	let paths: IEnginePaths;
	let runs: IEngineRun[];

	setup(() => {
		home = fs.mkdtempSync(join(os.tmpdir(), 'yoru-engine-'));
		dataDir = join(home, 'data', 'engine');
		paths = getEnginePaths(dataDir);
		runs = [];
	});

	teardown(async () => {
		for (const run of runs) {
			run.child.kill('SIGKILL');
		}
		await Promise.all(runs.map(run => run.exited));
		fs.rmSync(home, { recursive: true, force: true });
	});

	function launch(args: string[] = ['--data-dir', dataDir], nodeArgs: string[] = []): IEngineRun {
		const child = spawn(process.execPath, [...nodeArgs, join(outRoot, 'bootstrap-fork.js'), ...args], {
			// HOME keeps a mistake in these tests away from the real ~/.yoru
			env: { PATH: process.env['PATH'], HOME: home, VSCODE_ESM_ENTRYPOINT: 'vs/yoru/node/engine/engineMain', VSCODE_HANDLES_UNCAUGHT_ERRORS: 'true' },
			stdio: ['ignore', 'pipe', 'pipe'],
		});
		let stderr = '';
		child.stderr.on('data', chunk => stderr += chunk);
		const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null; stderr: string }>((resolve, reject) => {
			child.on('error', reject);
			child.on('close', (code, signal) => resolve({ code, signal, stderr }));
		});
		const started = new Promise<boolean>(resolve => {
			let stdout = '';
			child.stdout.on('data', chunk => {
				stdout += chunk;
				if (stdout.includes('YORU engine started')) {
					resolve(true);
				}
			});
			void exited.then(() => resolve(false));
		});
		const run = { child, started, exited };
		runs.push(run);
		return run;
	}

	function readLog(): string {
		return fs.readFileSync(paths.logFile, 'utf8');
	}

	for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) {
		test(`starts, stays up and stops cleanly on ${signal}`, async () => {
			const engine = launch();
			assert.strictEqual(await engine.started, true);
			assert.strictEqual((await readEngineInfo(paths.infoFile))?.pid, engine.child.pid);
			assert.strictEqual(fs.statSync(dataDir).mode & 0o777, 0o700);

			engine.child.kill(signal);
			assert.deepStrictEqual(await engine.exited, { code: 0, signal: null, stderr: '' });
			assert.strictEqual(fs.existsSync(paths.infoFile), false);
			assert.match(readLog(), new RegExp(`engine started \\(pid ${engine.child.pid},[^]*engine stopping: ${signal}\\n[^]*engine stopped\\n$`));
		});
	}

	test('a second engine for the same folder exits and names the first, which keeps running', async () => {
		const first = launch();
		assert.strictEqual(await first.started, true);

		const second = await launch().exited;
		assert.deepStrictEqual(second, { code: 3, signal: null, stderr: `The YORU engine is already running (pid ${first.child.pid}) for ${dataDir}.\n` });

		assert.strictEqual(first.child.exitCode, null);
		assert.strictEqual((await readEngineInfo(paths.infoFile))?.pid, first.child.pid);
	});

	test('engines with different folders run side by side', async () => {
		const both = [launch(), launch(['--data-dir', join(home, 'other')])];
		assert.deepStrictEqual(await Promise.all(both.map(run => run.started)), [true, true]);
	});

	test('of several engines started at once exactly one runs, also over the leftovers of a crash', async () => {
		fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
		fs.writeFileSync(paths.infoFile, JSON.stringify({ pid: 999_999, startedAt: '2026-01-01T00:00:00.000Z' }));

		const engines = [launch(), launch(), launch(), launch()];
		const started = await Promise.all(engines.map(run => run.started));
		assert.strictEqual(started.filter(value => value).length, 1);

		// The others must have been turned away by the lock, not have failed over a shared file.
		const others = await Promise.all(engines.filter((_, index) => !started[index]).map(run => run.exited));
		assert.deepStrictEqual(others.map(result => result.code), [3, 3, 3]);
	});

	test('accepts clients as soon as it says it started, and tells them when it stops', async () => {
		const engine = launch();
		assert.strictEqual(await engine.started, true);
		const client = store.add(await EngineClient.connect(paths.socketFile, 'test'));
		assert.strictEqual(client.engine.pid, engine.child.pid);
		assert.deepStrictEqual({ ...client.engine }, { ...await readEngineInfo(paths.infoFile), protocolVersion: client.engine.protocolVersion });

		const received: IEngineEvent[] = [];
		store.add(client.onDidReceiveEvent(event => received.push(event)));
		const closed = Event.toPromise(client.onDidClose);
		const { streamId } = await client.subscribe();
		await client.subscribe({ streamId, seq: 0 }); // from the first event of this engine
		engine.child.kill('SIGTERM');
		await closed;
		assert.deepStrictEqual(received.map(({ seq, type, payload }) => ({ seq, type, payload })), [
			{ seq: 1, type: 'engine.started', payload: { pid: engine.child.pid } },
			{ seq: 2, type: 'engine.stopping', payload: { reason: 'SIGTERM' } },
		]);
		assert.strictEqual((await engine.exited).code, 0);
		assert.strictEqual(fs.existsSync(paths.socketFile), false);
	});

	test('starts again after the engine was killed', async () => {
		const first = launch();
		assert.strictEqual(await first.started, true);
		first.child.kill('SIGKILL');
		await first.exited;
		assert.strictEqual((await readEngineInfo(paths.infoFile))?.pid, first.child.pid, 'a killed engine leaves its file behind');

		const second = launch();
		assert.strictEqual(await second.started, true);
		assert.strictEqual((await readEngineInfo(paths.infoFile))?.pid, second.child.pid);
		assert.strictEqual(store.add(await EngineClient.connect(paths.socketFile, 'test')).engine.pid, second.child.pid);
		assert.match(readLog(), new RegExp(`the previous engine \\(pid ${first.child.pid},.*did not stop cleanly`));
	});

	test('starts when the leftover pid now belongs to another program', async () => {
		fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
		fs.writeFileSync(paths.infoFile, JSON.stringify({ pid: process.pid, startedAt: '2026-01-01T00:00:00.000Z' }));
		assert.strictEqual(await launch().started, true);
	});

	test('starts when the leftover file is damaged', async () => {
		fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
		fs.writeFileSync(paths.infoFile, '{"pid": 12');
		assert.strictEqual(await launch().started, true);
	});

	test('survives its starter closing the output before the engine writes to it', async () => {
		// Stops the engine once its first write has failed, so the test needs no waiting.
		const stopAfterWrite = `const write = process.stdout.write;
			process.stdout.write = function (text) {
				return write.call(this, text, error => setImmediate(() => process.kill(process.pid, error ? 'SIGTERM' : 'SIGKILL')));
			};`;
		const engine = launch(undefined, ['--import', `data:text/javascript,${encodeURIComponent(stopAfterWrite)}`]);
		engine.child.stdout!.destroy();
		engine.child.stderr!.destroy();

		const { code, signal } = await engine.exited;
		assert.deepStrictEqual({ code, signal }, { code: 0, signal: null });
		assert.match(readLog(), /engine stopped\n$/);
		assert.doesNotMatch(readLog(), /crashed/);
	});

	test('logs a crash, exits with an error and does not block the next start', async () => {
		const engine = launch(undefined, ['--import', 'data:text/javascript,process.on("SIGUSR2",()=>{throw new Error("boom")})']);
		assert.strictEqual(await engine.started, true);
		engine.child.kill('SIGUSR2');
		const result = await engine.exited;
		assert.strictEqual(result.code, 1);
		assert.match(result.stderr, /^The YORU engine crashed: Error: boom/);
		assert.match(readLog(), /\[error\] the engine crashed: Error: boom/);
		assert.strictEqual(await launch().started, true);
	});

	test('warns when other users can open an existing data folder, and leaves the folder as it is', async () => {
		fs.mkdirSync(dataDir, { recursive: true });
		fs.chmodSync(dataDir, 0o755);
		assert.strictEqual(await launch().started, true);
		assert.match(readLog(), /\[warning\] other users of this computer can open/);
		assert.strictEqual(fs.statSync(dataDir).mode & 0o777, 0o755);
	});

	test('refuses wrong arguments', async () => {
		const results = await Promise.all([['--data-dir', 'relative/path'], ['--data-dir', ''], ['--unknown'], ['extra']].map(args => launch(args).exited));
		assert.deepStrictEqual(results.map(result => result.code), [2, 2, 2, 2]);
		assert.match(results[0].stderr, /^Usage: /);
	});

	test('says why it cannot start when the data folder is a file', async () => {
		fs.mkdirSync(dirname(dataDir), { recursive: true });
		fs.writeFileSync(dataDir, '');
		const result = await launch().exited;
		assert.strictEqual(result.code, 1);
		assert.match(result.stderr, /^The YORU engine could not start: EEXIST/);
	});

	test('says why it cannot start when the path is too long for a socket, and leaves nothing behind', async () => {
		dataDir = join(home, 'x'.repeat(100));
		const result = await launch(['--data-dir', dataDir]).exited;
		assert.strictEqual(result.code, 1);
		assert.match(result.stderr, /^The YORU engine could not start: the path of the data folder is too long/);
		assert.strictEqual(await readEngineInfo(getEnginePaths(dataDir).infoFile), undefined);
	});

	test('keeps its database over a restart, and says why it cannot start when a newer YORU has upgraded it', async () => {
		const first = launch();
		assert.strictEqual(await first.started, true);
		first.child.kill('SIGTERM');
		assert.strictEqual((await first.exited).code, 0);
		assert.match(readLog(), /engine database created/);
		assert.deepStrictEqual(fs.readdirSync(dataDir).sort(), ['engine.db', 'engine.lock', 'logs']);

		const setVersion = async (change: number) => {
			const database = await EngineDatabase.open(paths.databaseFile);
			const { user_version } = (await database.get<{ user_version: number }>('PRAGMA user_version'))!;
			await database.exec(`PRAGMA user_version = ${user_version + change}`);
			await database.close();
		};
		await setVersion(1);
		const refused = await launch().exited;
		assert.strictEqual(refused.code, 1);
		assert.match(refused.stderr, /^The YORU engine could not start: The engine database .* was made by a newer YORU/);
		assert.match(readLog(), /\[error\] the engine could not start: .*newer YORU/);

		await setVersion(-1);
		assert.strictEqual(await launch().started, true);
	});

	test('without arguments it uses the folder inside the YORU data folder', async () => {
		assert.strictEqual(await launch([]).started, true);
		assert.strictEqual(fs.existsSync(getEnginePaths(join(home, '.yoru', 'engine')).infoFile), true);
		assert.strictEqual(getDefaultEngineDataDir(false, home), join(home, '.yoru', 'engine'));
		assert.strictEqual(getDefaultEngineDataDir(true, home), join(home, '.yoru-dev', 'engine'));
	});
});
