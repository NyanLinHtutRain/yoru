/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import { join } from '../../../../base/common/path.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { AgentEvent } from '../../../common/engine/engineAgent.js';
import { AgentAction, PolicyDecision } from '../../../common/engine/enginePolicy.js';
import { IAgentAdapter, IAgentRequest, IAgentRun, IAgentSession } from '../../../node/engine/engineAdapter.js';
import { AgentRunner } from '../../../node/engine/engineAgentRunner.js';
import { AuditLog } from '../../../node/engine/engineAudit.js';
import { EngineDatabase } from '../../../node/engine/engineDatabase.js';
import { IEngineLog } from '../../../node/engine/engineLog.js';
import { getEnginePaths, IEnginePaths } from '../../../node/engine/enginePaths.js';
import { IPolicyContext, PolicyGate } from '../../../node/engine/enginePolicyGate.js';
import { openEngineStore } from '../../../node/engine/engineStore.js';
import { FakeAdapter, FakeStep } from './fakeAdapter.js';

const SECRET = 'ghp' + '_' + 'a1B2c3D4'.repeat(5);

interface IAuditRow {
	readonly task_id: number | null;
	readonly run_id: number | null;
	readonly actor: string;
	readonly action: string;
	readonly target: string | null;
	readonly detail: string | null;
}

suite('YORU engine safety', function () {
	ensureNoDisposablesAreLeakedInTestSuite();
	this.timeout(60_000);

	let folder: string;
	let worktree: string;
	let paths: IEnginePaths;
	let database: EngineDatabase;
	let errors: string[];
	let gate: PolicyGate;
	let runner: AgentRunner;
	let context: IPolicyContext;
	let sessions: IAgentSession[];
	const log: IEngineLog = { info: () => { }, warn: message => errors.push(message), error: message => errors.push(message) };

	setup(async () => {
		folder = await fs.promises.realpath(await fs.promises.mkdtemp(join(os.tmpdir(), 'yoru-safety-')));
		paths = getEnginePaths(join(folder, 'engine'));
		worktree = join(paths.worktreesDir, '1', '1', 'app');
		await fs.promises.mkdir(worktree, { recursive: true });
		errors = [];
		sessions = [];
		database = await openEngineStore(paths.databaseFile, log);
		const audit = new AuditLog(database);
		gate = new PolicyGate(paths, audit, log);
		runner = new AgentRunner(paths.runsDir, gate, audit, log);
		context = { taskId: 1, runId: 2, actor: 'claude', mode: 'work', cwd: worktree, defaultBranch: 'main' };
	});

	teardown(async () => {
		await Promise.all(sessions.map(session => session.stop()));
		await database.close();
		await fs.promises.rm(folder, { recursive: true, force: true });
	});

	/** The entries as `action target detail`, without the times. */
	async function audited(): Promise<unknown[][]> {
		const rows = await database.all<IAuditRow>('SELECT * FROM audit ORDER BY id');
		return rows.map(({ task_id, run_id, actor, action, target, detail }) => [task_id, run_id, actor, action, target, detail && JSON.parse(detail)]);
	}

	function start(adapter: IAgentAdapter, request: Partial<IAgentRequest> = {}): IAgentSession {
		const session = runner.start(adapter, { mode: 'work', cwd: worktree, prompt: 'P', ...request }, { taskId: 1, runId: 2, defaultBranch: 'main' });
		sessions.push(session);
		return session;
	}

	async function all(session: IAgentSession): Promise<AgentEvent[]> {
		const events: AgentEvent[] = [];
		for await (const event of session.events) {
			if (event.type !== 'session') {
				events.push(event);
			}
		}
		return events;
	}

	/** An agent that asks for permission, and says what it was told. */
	class AskingAdapter extends FakeAdapter {
		readonly answers: PolicyDecision[] = [];
		lastRun: IAgentRun | undefined;

		constructor(private readonly actions: readonly AgentAction[], script: readonly FakeStep[] = []) {
			super(script, { id: 'claude' });
		}

		override start(run: IAgentRun): IAgentSession {
			this.lastRun = run;
			const session = super.start(run);
			const events = this.askFirst(run, session);
			return { events, stop: () => session.stop() };
		}

		private async *askFirst(run: IAgentRun, session: IAgentSession): AsyncIterable<AgentEvent> {
			for (const action of this.actions) {
				this.answers.push(await run.ask(action));
			}
			yield* session.events;
		}
	}

	suite('gate', () => {
		test('answers every request and records the answer', async () => {
			assert.deepStrictEqual(await gate.ask(context, { type: 'command', command: 'npm test' }), { allowed: true });
			const denied = await gate.ask(context, { type: 'command', command: 'sudo ls' });
			assert.ok(!denied.allowed && denied.rule === 'superuser' && denied.reason);
			const file = await gate.ask(context, { type: 'file_read', path: '.env' });
			assert.ok(!file.allowed && file.rule === 'secret_files');
			assert.deepStrictEqual(await gate.ask(context, { type: 'tool_call', tool: 'search', input: 'x' }), { allowed: true });
			assert.deepStrictEqual(await audited(), [
				[1, 2, 'claude', 'permission', 'npm test', { type: 'command', allowed: true }],
				[1, 2, 'claude', 'permission', 'sudo ls', { type: 'command', allowed: false, rule: 'superuser', reason: denied.reason }],
				[1, 2, 'claude', 'permission', '.env', { type: 'file_read', allowed: false, rule: 'secret_files', reason: file.reason }],
				[1, 2, 'claude', 'permission', 'search: x', { type: 'tool_call', allowed: true }],
			]);
		});

		test('allows nothing in a text run', async () => {
			for (const action of [{ type: 'command', command: 'ls' }, { type: 'file_read', path: 'a' }, { type: 'tool_call', tool: 'search' }] as const) {
				const answer = await gate.ask({ ...context, mode: 'text' }, action);
				assert.ok(!answer.allowed && answer.rule === 'no_tools');
			}
		});

		test('allows nothing that it cannot record, and still answers', async () => {
			const failing = new PolicyGate(paths, new AuditLog({ ...database, run: async () => { throw new Error('disk full'); } } as unknown as EngineDatabase), log);
			const hanging = new PolicyGate(paths, new AuditLog({ ...database, run: () => new Promise(() => { }) } as unknown as EngineDatabase), log, 20);
			for (const broken of [failing, hanging]) {
				const answer = await broken.ask(context, { type: 'command', command: 'ls' });
				assert.ok(!answer.allowed && answer.rule === 'not_recorded');
				const denied = await broken.ask(context, { type: 'command', command: 'sudo ls' });
				assert.ok(!denied.allowed && denied.rule === 'superuser');
			}
			assert.strictEqual(errors.length, 4);
		});

		test('does not let the engine merge yet', async () => {
			const answer = await gate.merge(1, 5, 'abc');
			assert.ok(!answer.allowed && answer.rule === 'merge');
			assert.deepStrictEqual(await audited(), [[1, null, 'engine', 'merge', '#5', { commit: 'abc', allowed: false, rule: 'merge', reason: answer.reason }]]);
		});

		test('gives adapters the rules as patterns', () => {
			const rules = gate.rules(context);
			const has = (list: readonly { pattern: string }[], pattern: string) => list.some(entry => entry.pattern === pattern);
			assert.ok(has(rules.commands, 'sudo *') && has(rules.commands, 'git push * main'));
			assert.ok(has(rules.files, '**/.env') && has(rules.files, `${paths.runsDir}/**`));
			assert.strictEqual(rules.mode, 'work');
		});
	});

	suite('audit log', () => {
		test('stores no secrets, and cuts very long commands', async () => {
			await new AuditLog(database).record({ actor: 'engine', action: 'command', target: `echo ${SECRET} ${'x'.repeat(100_000)}`, detail: { deep: [SECRET] } });
			const [[, , , , target, detail]] = await audited();
			assert.ok(typeof target === 'string' && target.startsWith('echo [secret] xxx') && target.length < 70_000 && target.endsWith('more characters)'));
			assert.deepStrictEqual(detail, { deep: ['[secret]'] });
		});
	});

	suite('runs', () => {
		test('gives the agent its own settings, and deletes them after the run', async () => {
			let files: string[] = [];
			let modes: number[] = [];
			const adapter = new FakeAdapter(run => {
				files = fs.readdirSync(run.settingsDir);
				modes = [run.settingsDir, join(run.settingsDir, 'rules.json')].map(path => fs.statSync(path).mode & 0o777);
				return [{ run: `cp "${run.settingsDir}/rules.json" copy.json` }];
			});
			await fs.promises.mkdir(join(paths.runsDir, '2'), { recursive: true });
			await fs.promises.writeFile(join(paths.runsDir, '2', 'old.json'), 'from before a crash');

			assert.strictEqual((await all(start(adapter))).at(-1)?.type, 'done');
			assert.deepStrictEqual([files, modes], [['rules.json'], [0o700, 0o600]]);
			assert.ok(!adapter.runs[0].settingsDir.startsWith(worktree));
			assert.deepStrictEqual(JSON.parse(await fs.promises.readFile(join(worktree, 'copy.json'), 'utf8')), JSON.parse(JSON.stringify(gate.rules(context))));
			assert.deepStrictEqual(await fs.promises.readdir(paths.runsDir), []);
		});

		test('deletes the settings after a stop and after a failed start', async () => {
			const session = start(new FakeAdapter([{ write: 'a.txt' }, { hang: true }]));
			for await (const event of session.events) {
				if (event.type === 'file_write') {
					break;
				}
			}
			assert.deepStrictEqual(await fs.promises.readdir(paths.runsDir), ['2']);
			await session.stop();
			assert.deepStrictEqual(await fs.promises.readdir(paths.runsDir), []);

			const events = await all(start({ id: 'claude', capabilities: () => ({ mcp: true, vision: true, maxContext: undefined }), permissions: () => ({ files: { '../x': '' }, notEnforced: [] }), start: () => assert.fail('must not start') }));
			assert.deepStrictEqual(events.map(event => event.type), ['error', 'done']);
			assert.deepStrictEqual(await fs.promises.readdir(paths.runsDir), []);
		});

		test('starts nothing when it is stopped before', async () => {
			const adapter = new FakeAdapter([{ write: 'a.txt' }]);
			const session = start(adapter);
			await session.stop();
			assert.deepStrictEqual(await all(session), [{ type: 'done', outcome: 'stopped' }]);
			assert.strictEqual(adapter.runs.length, 0);
		});

		test('tells the user which rules the agent cannot enforce', async () => {
			const events = await all(start(new FakeAdapter([], { notEnforced: ['secret_files'] })));
			assert.deepStrictEqual(events[0], { type: 'rules_not_enforced', rules: ['secret_files'] });
			assert.deepStrictEqual(await audited(), [[1, 2, 'acp:fake', 'run', null, { mode: 'work', notEnforced: ['secret_files'] }]]);
		});

		test('answers permission requests, and shows the denied ones', async () => {
			const adapter = new AskingAdapter([{ type: 'command', command: 'ls' }, { type: 'command', command: `sudo ls ${SECRET}` }]);
			const events = await all(start(adapter));
			assert.deepStrictEqual(adapter.answers.map(answer => answer.allowed), [true, false]);
			assert.deepStrictEqual(events.map(event => event.type), ['denied', 'done']);
			assert.ok(events[0].type === 'denied' && events[0].target === 'sudo ls [secret]' && events[0].rule === 'superuser');
			const late = await adapter.lastRun!.ask({ type: 'command', command: 'ls' });
			assert.ok(!late.allowed, 'after the run');
		});

		test('records what the agent does, and marks what breaks a rule', async () => {
			const events = await all(start(new FakeAdapter([
				{ run: 'true' },
				{ write: 'a.txt' },
				{ event: { type: 'file_read', path: 'a.txt' } },
				{ event: { type: 'file_read', path: '.env' } },
				{ event: { type: 'command', command: 'rm -rf x', exitCode: 0 } },
			])));
			assert.deepStrictEqual(events.slice(3, 5), [{ type: 'file_read', path: '.env', rule: 'secret_files' }, { type: 'command', command: 'rm -rf x', exitCode: 0, rule: 'recursive_delete' }]);
			assert.deepStrictEqual((await audited()).slice(1).map(row => row.slice(3)), [
				['command', 'true', { exitCode: 0 }],
				['file_write', 'a.txt', {}],
				['file_read', '.env', { rule: 'secret_files' }],
				['command', 'rm -rf x', { exitCode: 0, rule: 'recursive_delete' }],
			]);
		});

		test('masks secrets in every event', async () => {
			const events = await all(start(new FakeAdapter([{ event: { type: 'message', text: `it is ${SECRET}` } }, { print: SECRET, to: 'stderr' }, { event: { type: 'command', command: `echo ${SECRET}` } }, { exit: 1 }])));
			assert.ok(events.length >= 5);
			assert.ok(!JSON.stringify(events).includes(SECRET) && !JSON.stringify(await audited()).includes(SECRET));
		});

		test('ends the agent when the audit log cannot be written', async () => {
			const broken = new AuditLog({ run: async (sql: string, ...params: unknown[]) => { if (params[4] === 'command') { throw new Error('disk full'); } return { changes: 1, lastId: 1 }; } } as unknown as EngineDatabase);
			runner = new AgentRunner(paths.runsDir, gate, broken, log);
			const adapter = new FakeAdapter([{ run: 'true' }, { hang: true }]);
			const events = await all(start(adapter));
			assert.deepStrictEqual(events.at(-1), { type: 'done', outcome: 'failed' });
			assert.ok(events.some(event => event.type === 'error' && event.message.includes('disk full')));
			assert.ok(!events.some(event => event.type === 'command'));
		});
	});
});
