/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import { join } from '../../../../base/common/path.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { EngineLog } from '../../../node/engine/engineLog.js';

suite('YORU engine log', () => {
	ensureNoDisposablesAreLeakedInTestSuite();

	let folder: string;
	let file: string;

	setup(() => {
		folder = fs.mkdtempSync(join(os.tmpdir(), 'yoru-log-'));
		file = join(folder, 'logs', 'engine.log');
	});

	teardown(() => fs.rmSync(folder, { recursive: true, force: true }));

	/** The messages in a log file, without the time. */
	function messages(path: string): string[] {
		return fs.readFileSync(path, 'utf8').trimEnd().split('\n').map(line => line.replace(/^\S+ /, ''));
	}

	test('appends to an existing log and records level, time and error stack', async () => {
		const first = await EngineLog.open(file);
		first.info('one');
		await first.close();
		const second = await EngineLog.open(file);
		second.warn('two');
		second.error('three', new Error('boom'));
		await second.close();

		assert.match(fs.readFileSync(file, 'utf8'), /^\d{4}-\d\d-\d\dT[\d:.]+Z \[info\] one\n/);
		assert.deepStrictEqual(messages(file).slice(0, 3), ['[info] one', '[warning] two', '[error] three: Error: boom']);
	});

	test('masks secrets', async () => {
		const secret = 'ghp' + '_' + 'a1B2c3D4'.repeat(5);
		const log = await EngineLog.open(file);
		log.warn(`got ${secret}`);
		log.error('failed', new Error(secret));
		await log.close();
		assert.ok(!fs.readFileSync(file, 'utf8').includes(secret));
		assert.strictEqual(messages(file)[0], '[warning] got [secret]');
	});

	test('rotates by size, keeps the newest files and drops the oldest', async () => {
		const log = await EngineLog.open(file, { maxFileSize: 60, maxFiles: 3 }); // room for one line per file
		for (const name of ['a', 'b', 'c', 'd', 'e']) {
			log.info(name.repeat(20));
		}
		await log.close();

		const files = fs.readdirSync(join(folder, 'logs')).sort();
		assert.deepStrictEqual(files.map(name => [name, messages(join(folder, 'logs', name))]), [
			['engine.1.log', [`[info] ${'d'.repeat(20)}`]],
			['engine.2.log', [`[info] ${'c'.repeat(20)}`]],
			['engine.log', [`[info] ${'e'.repeat(20)}`]],
		]);
	});

	test('counts what an earlier engine wrote towards the size', async () => {
		const first = await EngineLog.open(file, { maxFileSize: 60 });
		first.info('a'.repeat(20));
		await first.close();
		const second = await EngineLog.open(file, { maxFileSize: 60 });
		second.info('b'.repeat(20));
		await second.close();

		assert.deepStrictEqual(messages(file), [`[info] ${'b'.repeat(20)}`]);
	});

	test('writing after close, or after the folder is gone, does not throw', async () => {
		const log = await EngineLog.open(file, { maxFileSize: 60 });
		fs.rmSync(join(folder, 'logs'), { recursive: true });
		log.info('a'.repeat(20));
		log.info('b'.repeat(20));
		await log.close();
		log.info('after close');
	});
});
