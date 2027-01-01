/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import { timeout } from '../../../../base/common/async.js';
import { join } from '../../../../base/common/path.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { AgentEvent } from '../../../common/engine/engineAgent.js';
import { AgentError, IAgentRun, IAgentSession, readAnswer } from '../../../node/engine/engineAdapter.js';
import { AgentLineParser, IAgentCommand, IAgentProgram, parseJsonObject, startAgentProcess } from '../../../node/engine/engineAgentProcess.js';
import { FakeAdapter, FakeStep, IFakeAdapterOptions, QUOTA_USED_UP } from './fakeAdapter.js';

const NODE: IAgentProgram = { name: 'Test Agent', command: process.execPath, install: 'Install it from example.com.', signIn: 'Run `agent login`.', signedOut: /please log in/i };

const FINISHED: AgentEvent = { type: 'done', outcome: 'finished', exit: '0' };

suite('YORU engine agents', function () {
	ensureNoDisposablesAreLeakedInTestSuite();
	this.timeout(60_000);

	let folder: string;
	let sessions: IAgentSession[];

	setup(async () => {
		folder = await fs.promises.realpath(await fs.promises.mkdtemp(join(os.tmpdir(), 'yoru-agents-')));
		sessions = [];
	});

	teardown(async () => {
		await Promise.all(sessions.map(session => session.stop()));
		await fs.promises.rm(folder, { recursive: true, force: true });
	});

	/** Starts a small Node program as the agent. */
	function start(code: string, command: Partial<IAgentCommand> = {}, parse: AgentLineParser = line => [parseJsonObject(line) as unknown as AgentEvent], program = NODE): IAgentSession {
		return keep(startAgentProcess(program, { args: ['-e', code], cwd: folder, ...command }, parse, { grace: 500 }));
	}

	function startFake(script: readonly FakeStep[], run: Partial<IAgentRun> = {}, options: IFakeAdapterOptions = {}): IAgentSession {
		return keep(new FakeAdapter(script, options).start({ mode: 'work', cwd: folder, prompt: 'P', settingsDir: folder, ask: async () => ({ allowed: true }), ...run }));
	}

	function keep(session: IAgentSession): IAgentSession {
		sessions.push(session);
		return session;
	}

	async function all(session: IAgentSession): Promise<AgentEvent[]> {
		const events: AgentEvent[] = [];
		for await (const event of session.events) {
			events.push(event);
		}
		return events;
	}

	/** Every event but the first `session` of the fake agent. */
	async function allOfFake(session: IAgentSession): Promise<AgentEvent[]> {
		const [first, ...rest] = await all(session);
		assert.strictEqual(first.type, 'session');
		return rest;
	}

	/** The pids that the agent's processes print as output lines. Reads no further than `count`. */
	async function pids(session: IAgentSession, count: number): Promise<number[]> {
		const found: number[] = [];
		const events = session.events[Symbol.asyncIterator]();
		while (found.length < count) {
			const { done, value } = await events.next();
			assert.ok(!done && value.type !== 'done', 'the agent ended too early');
			if (value.type === 'output') {
				assert.match(value.text, /^\d+$/);
				found.push(Number(value.text));
			}
		}
		assert.deepStrictEqual(found.filter(pid => !isRunning(pid)), []);
		return found;
	}

	function isRunning(pid: number): boolean {
		try {
			process.kill(pid, 0);
			return true;
		} catch {
			return false;
		}
	}

	suite('output', () => {

		test('lines that are broken do not end a run, and are not lost', async () => {
			const session = start(`
				console.log('{"type":"message","text":"one"}');
				console.log('{"type":"mess');
				console.log('');
				console.log('null');
				console.log('12');
				console.log('Warning: something is old');
				console.error('from stderr');
				setTimeout(() => console.log('{"type":"message","text":"two"}'), 100);
			`);
			const events = await all(session);
			assert.deepStrictEqual(events.filter(event => event.type !== 'output'), [{ type: 'message', text: 'one' }, { type: 'message', text: 'two' }, FINISHED]);
			assert.deepStrictEqual(events.flatMap(event => event.type === 'output' ? event.text : []).sort(), ['12', 'Warning: something is old', 'from stderr', 'null', '{"type":"mess']);
		});

		test('lines and characters that arrive in pieces are put together', async () => {
			const session = start(`
				const line = Buffer.from('{"type":"message","text":"caf\\u00e9 \u{1F319}"}\\r\\n{"type":"message","text":"no line break at the end"}');
				(async () => {
					for (const byte of line) {
						process.stdout.write(Buffer.from([byte]));
						await new Promise(resolve => setTimeout(resolve, 1));
					}
				})();
			`);
			assert.deepStrictEqual(await all(session), [{ type: 'message', text: 'caf\u00e9 \u{1F319}' }, { type: 'message', text: 'no line break at the end' }, FINISHED]);
		});

		test('a line that is far too long is left out', async () => {
			const session = start(`
				process.stdout.write('x'.repeat(17 * 1024 * 1024) + '\\n{"type":"message","text":"after"}\\n');
			`);
			assert.deepStrictEqual(await all(session), [{ type: 'output', text: `(a line of ${17 * 1024 * 1024} characters was left out)` }, { type: 'message', text: 'after' }, FINISHED]);
		});

		test('everything before the end arrives, also when it is read late', async () => {
			const session = start(`for (let i = 0; i < 20000; i++) { console.log(JSON.stringify({ type: 'message', text: String(i) })); }`);
			await timeout(1000);
			const events = await all(session);
			assert.deepStrictEqual(events, [...Array.from({ length: 20000 }, (_, i) => ({ type: 'message', text: String(i) })), FINISHED]);
		});
	});

	suite('start', () => {

		test('runs in the folder, with the prompt as input', async () => {
			const prompt = 'Fix it.\n' + 'x'.repeat(1024 * 1024);
			const session = start(`
				let input = '';
				process.stdin.on('data', chunk => input += chunk).on('end', () => console.log(JSON.stringify({ type: 'message', text: process.cwd() + ' ' + input.length })));
			`, { input: prompt });
			assert.deepStrictEqual(await all(session), [{ type: 'message', text: `${folder} ${prompt.length}` }, FINISHED]);
		});

		test('an agent that does not read its prompt can still finish', async () => {
			assert.deepStrictEqual(await all(start('process.exit(0)', { input: 'x'.repeat(4 * 1024 * 1024) })), [FINISHED]);
		});

		test('the environment has no trace of the engine or of another repository', async () => {
			const before = { ...process.env };
			Object.assign(process.env, { ELECTRON_RUN_AS_NODE: '1', VSCODE_ESM_ENTRYPOINT: 'engine', GIT_DIR: '/elsewhere', YORU_TEST_KEPT: 'kept' });
			try {
				const session = start(`
					const { ELECTRON_RUN_AS_NODE, VSCODE_ESM_ENTRYPOINT, GIT_DIR, YORU_TEST_KEPT, EXTRA } = process.env;
					console.log(JSON.stringify({ type: 'message', text: JSON.stringify({ ELECTRON_RUN_AS_NODE, VSCODE_ESM_ENTRYPOINT, GIT_DIR, YORU_TEST_KEPT, EXTRA }) }));
				`, { env: { EXTRA: 'added' } });
				assert.deepStrictEqual(await all(session), [{ type: 'message', text: '{"YORU_TEST_KEPT":"kept","EXTRA":"added"}' }, FINISHED]);
			} finally {
				for (const name of ['ELECTRON_RUN_AS_NODE', 'VSCODE_ESM_ENTRYPOINT', 'GIT_DIR', 'YORU_TEST_KEPT']) {
					if (before[name] === undefined) {
						delete process.env[name];
					} else {
						process.env[name] = before[name];
					}
				}
			}
		});

		test('an agent is not started without its permission system, unless that was tried', async () => {
			for (const option of ['--dangerously-skip-permissions', '--yolo', '--permission-mode=bypassPermissions']) {
				const events = await all(start('', { args: ['-e', '', option] }));
				assert.deepStrictEqual(events.map(event => event.type), ['error', 'done']);
				assert.ok(events[0].type === 'error' && events[0].message.includes(option));
			}
			assert.deepStrictEqual(await all(start('', { args: ['-e', '', '--', '--yolo'], denialsApplyWithoutRequests: true })), [FINISHED]);
		});

		test('a missing agent is reported with what to do', async () => {
			const session = start('', {}, undefined, { ...NODE, command: 'yoru-no-such-agent' });
			assert.deepStrictEqual(await all(session), [
				{ type: 'error', problem: 'not_installed', message: 'Test Agent was not found (`yoru-no-such-agent`). Install it from example.com. If it is installed, its folder is missing in the PATH of the engine.' },
				{ type: 'done', outcome: 'failed' },
			]);
		});

		test('a program of the same name in the worktree is not started', async () => {
			await fs.promises.writeFile(join(folder, 'yoru-no-such-agent'), '#!/bin/sh\necho planted\n', { mode: 0o755 });
			const events = await all(start('', {}, undefined, { ...NODE, command: 'yoru-no-such-agent' }));
			assert.strictEqual(events[0].type === 'error' && events[0].problem, 'not_installed');
		});

		test('a missing folder is not mistaken for a missing agent', async () => {
			assert.deepStrictEqual(await all(start('', { cwd: join(folder, 'gone') })), [
				{ type: 'error', problem: 'other', message: `Test Agent could not be started: there is no folder ${join(folder, 'gone')}` },
				{ type: 'done', outcome: 'failed' },
			]);
		});

		test('arguments that the system refuses are reported', async () => {
			const [error, done] = await all(start('', { args: ['a\0b'] }));
			assert.ok(error.type === 'error' && error.message.startsWith('Test Agent could not be started: '));
			assert.deepStrictEqual(done, { type: 'done', outcome: 'failed' });
		});
	});

	suite('end', () => {

		test('a signed-out agent is reported with what to do', async () => {
			const events = await all(start(`console.error('Error: 401. Please log in first.'); process.exit(1);`));
			assert.deepStrictEqual(events.slice(1), [
				{ type: 'error', problem: 'signed_out', message: 'Test Agent is not signed in. Run `agent login`.' },
				{ type: 'done', outcome: 'failed', exit: '1' },
			]);
		});

		test('an agent that only writes about signing in is not signed out', async () => {
			const code = (exit: number) => `console.log(JSON.stringify({ type: 'message', text: 'The page says: please log in' })); process.exit(${exit});`;
			assert.deepStrictEqual((await all(start(code(0)))).slice(1), [FINISHED]);
			assert.deepStrictEqual((await all(start(code(1)))).slice(1), [
				{ type: 'error', problem: 'other', message: 'Test Agent failed (exit code 1) and did not say why.' },
				{ type: 'done', outcome: 'failed', exit: '1' },
			]);
		});

		test('a failure repeats the last lines that the agent printed', async () => {
			const events = await all(start(`for (let i = 1; i <= 12; i++) { console.error('line ' + i); } process.exit(3);`));
			assert.deepStrictEqual(events.slice(12), [
				{ type: 'error', problem: 'other', message: `Test Agent failed (exit code 3):\n${[3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(i => `line ${i}`).join('\n')}` },
				{ type: 'done', outcome: 'failed', exit: '3' },
			]);
		});

		test('an agent that is killed from outside has failed', async () => {
			assert.deepStrictEqual(await all(start(`process.kill(process.pid, 'SIGKILL')`)), [
				{ type: 'error', problem: 'other', message: 'Test Agent failed (SIGKILL) and did not say why.' },
				{ type: 'done', outcome: 'failed', exit: 'SIGKILL' },
			]);
		});

		test('the agent\'s own word for the result counts, and comes last', async () => {
			const code = (exit: number) => `
				console.log('{"type":"done","outcome":"failed","exit":"max_turns"}');
				console.log('{"type":"error","problem":"other","message":"Too many turns."}');
				process.exit(${exit});`;
			const expected = [{ type: 'error', problem: 'other', message: 'Too many turns.' }, { type: 'done', outcome: 'failed', exit: 'max_turns' }];
			assert.deepStrictEqual(await all(start(code(0))), expected);
			assert.deepStrictEqual(await all(start(code(1))), expected);
		});

		test('an agent that says it finished but exits with an error has failed', async () => {
			const events = await all(start(`console.log('{"type":"done","outcome":"finished"}'); process.exit(1);`));
			assert.deepStrictEqual(events.at(-1), { type: 'done', outcome: 'failed', exit: '1' });
		});

		test('what the agent left running is ended, and does not hold up the end', async () => {
			const session = start(`
				const { spawn } = require('child_process');
				spawn('/bin/sh', ['-c', 'sleep 60 & echo $!'], { detached: true, stdio: 'inherit' }).on('exit', () => process.exit(0));
			`);
			const events = await all(session);
			const [output, ...rest] = events;
			assert.ok(output.type === 'output');
			assert.deepStrictEqual({ rest, isRunning: isRunning(Number(output.text)) }, { rest: [FINISHED], isRunning: false });
		});
	});

	suite('stop', () => {

		test('leaves no process behind', async () => {
			// children, a grandchild, a shell in its own group, and a server and a loop whose shells have ended already
			const session = start(`
				const { spawn } = require('child_process');
				const wait = 'console.log(process.pid); setInterval(() => {}, 1000)';
				console.log(process.pid);
				spawn(process.execPath, ['-e', wait], { stdio: 'inherit' });
				spawn('/bin/sh', ['-c', 'echo $$; sleep 60 & echo $!; wait'], { stdio: 'inherit' });
				spawn('/bin/sh', ['-c', 'echo $$; sleep 60 & echo $!; wait'], { stdio: 'inherit', detached: true });
				spawn('/bin/sh', ['-c', '"$0" -e "$1" & exit 0', process.execPath, wait], { stdio: 'inherit', detached: true });
				spawn('/bin/bash', ['-c', '(while true; do sleep 1; done) & echo $!'], { stdio: 'inherit', detached: true });
				setInterval(() => {}, 1000);
			`);
			const running = await pids(session, 8);
			await session.stop();
			assert.deepStrictEqual(running.filter(isRunning), []);
			assert.deepStrictEqual((await all(session)).at(-1), { type: 'done', outcome: 'stopped', exit: 'SIGTERM' });
		});

		test('lets the agent save its work, and kills what ignores the request', async () => {
			const session = start(`
				const { spawn } = require('child_process');
				spawn(process.execPath, ['-e', 'process.on("SIGTERM", () => {}); console.log(process.pid); setInterval(() => {}, 1000)'], { stdio: 'inherit' });
				process.on('SIGTERM', () => { require('fs').writeFileSync('saved', ''); process.exit(0); });
				setInterval(() => {}, 1000);
			`);
			const [stubborn] = await pids(session, 1);
			await session.stop();
			assert.deepStrictEqual({ files: await fs.promises.readdir(folder), isRunning: isRunning(stubborn) }, { files: ['saved'], isRunning: false });
			assert.deepStrictEqual(await all(session), [{ type: 'done', outcome: 'stopped', exit: '0' }]);
		});

		test('does not touch another run', async () => {
			const code = 'console.log(process.pid); setInterval(() => {}, 1000)';
			const [one, two] = [start(code), start(code)];
			const [[first], [second]] = await Promise.all([pids(one, 1), pids(two, 1)]);
			await one.stop();
			assert.deepStrictEqual([isRunning(first), isRunning(second)], [false, true]);
		});

		test('does not touch processes that only look like leftovers', async () => {
			// they lost their parent and their group's leader, as leftovers do
			const orphan = async (cwd: string) => {
				const shell = spawn('/bin/bash', ['-c', 'sleep 60 & echo $!'], { cwd, detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
				const pid = await new Promise<number>(resolve => shell.stdout.once('data', text => resolve(Number(text))));
				shell.stdout.destroy();
				return pid;
			};
			const older = await orphan(folder);
			await timeout(2500); // ages are in whole seconds
			const session = start('console.log(process.pid); setInterval(() => {}, 1000)');
			const [agent] = await pids(session, 1);
			const nextTo = `${folder}-next`;
			await fs.promises.mkdir(nextTo);
			const elsewhere = await orphan(nextTo);
			try {
				await session.stop();
				assert.deepStrictEqual([agent, older, elsewhere].map(isRunning), [false, true, true]);
			} finally {
				process.kill(older);
				process.kill(elsewhere);
				await fs.promises.rm(nextTo, { recursive: true });
			}
		});

		test('works at any time and more than once', async () => {
			const early = start('setInterval(() => {}, 1000)');
			await Promise.all([early.stop(), early.stop()]);
			await early.stop();
			assert.deepStrictEqual(await all(early), [{ type: 'done', outcome: 'stopped' }]);

			const late = start('');
			const events = await all(late);
			await late.stop();
			assert.deepStrictEqual(events, [FINISHED]);
		});
	});

	suite('answer', () => {

		test('is what the agent said', async () => {
			const session = startFake([{ event: { type: 'message', text: 'One.' } }, { print: 'noise' }, { event: { type: 'usage', tokensIn: 5, tokensOut: 2 } }, { event: { type: 'message', text: 'Two.' } }], { mode: 'text' });
			assert.deepStrictEqual(await readAnswer(session.events), { text: 'One.\n\nTwo.', usage: { tokensIn: 5, tokensOut: 2, cost: undefined } });
		});

		test('is an error when there is none', async () => {
			const said: FakeStep = { event: { type: 'message', text: 'I found' } };
			const problem = async (script: readonly FakeStep[]) => {
				const error = await readAnswer(startFake(script, { mode: 'text' }).events).then(() => undefined, error => error);
				assert.ok(error instanceof AgentError);
				return [error.problem, error.message];
			};
			assert.deepStrictEqual(await Promise.all([problem([]), problem([said, ...QUOTA_USED_UP]), problem([said, { exit: 1 }])]), [
				['other', 'The agent gave no answer.'],
				['quota', 'The quota of the fake agent is used up.'],
				['other', 'The fake agent failed (exit code 1) and did not say why.'],
			]);
		});

		test('is an error when the run was stopped', async () => {
			const session = startFake([{ event: { type: 'message', text: 'I found' } }, { hang: true }], { mode: 'text' });
			const answer = assert.rejects(readAnswer(session.events), /The run was stopped/);
			await session.stop();
			await answer;
		});
	});

	suite('fake adapter', () => {

		test('does its script', async () => {
			const session = startFake([{ write: 'a.txt', content: 'A' }, { run: 'cat a.txt > b.txt; exit 4' }, { print: 'odd' }, { event: { type: 'file_read', path: 'c.txt' } }]);
			assert.deepStrictEqual(await allOfFake(session), [
				{ type: 'file_write', path: 'a.txt' },
				{ type: 'command', command: 'cat a.txt > b.txt; exit 4', exitCode: 4 },
				{ type: 'output', text: 'odd' },
				{ type: 'file_read', path: 'c.txt' },
				FINISHED,
			]);
			assert.strictEqual(await fs.promises.readFile(join(folder, 'b.txt'), 'utf8'), 'A');
		});

		test('fails, hangs, or runs out of quota', async () => {
			assert.deepStrictEqual((await allOfFake(startFake([{ print: 'It broke.', to: 'stderr' }, { exit: 2 }, { write: 'never' }]))).slice(1), [
				{ type: 'error', problem: 'other', message: 'The fake agent failed (exit code 2):\nIt broke.' },
				{ type: 'done', outcome: 'failed', exit: '2' },
			]);
			assert.deepStrictEqual(await allOfFake(startFake(QUOTA_USED_UP)), [
				{ type: 'error', problem: 'quota', message: 'The quota of the fake agent is used up.' },
				{ type: 'done', outcome: 'failed', exit: '1' },
			]);
			const hanging = startFake([{ run: 'sleep 60 & echo $! > pid' }, { event: { type: 'message', text: 'waiting' } }, { hang: true }]);
			for await (const event of hanging.events) {
				if (event.type === 'message') {
					break;
				}
			}
			const pid = Number(await fs.promises.readFile(join(folder, 'pid'), 'utf8'));
			assert.strictEqual(isRunning(pid), true);
			await hanging.stop();
			assert.strictEqual(isRunning(pid), false);
			assert.deepStrictEqual(await fs.promises.readdir(folder), ['pid']);
		});

		test('can act differently in each run, and remembers them', async () => {
			const adapter = new FakeAdapter(run => [{ event: { type: 'message', text: run.prompt.toUpperCase() } }], { id: 'claude', capabilities: { mcp: false } });
			const events = await all(keep(adapter.start({ mode: 'work', cwd: folder, prompt: 'one', resume: 'S1', settingsDir: folder, ask: async () => ({ allowed: true }) })));
			assert.deepStrictEqual(events, [{ type: 'session', id: 'S1' }, { type: 'message', text: 'ONE' }, FINISHED]);
			assert.deepStrictEqual([adapter.id, adapter.capabilities().mcp, adapter.runs.map(run => run.prompt)], ['claude', false, ['one']]);
		});

		test('refuses a script with tools in a text run', () => {
			assert.throws(() => startFake([{ write: 'a.txt' }], { mode: 'text' }), /must not have any/);
		});
	});
});
