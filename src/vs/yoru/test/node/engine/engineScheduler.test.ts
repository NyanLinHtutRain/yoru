/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import { DeferredPromise } from '../../../../base/common/async.js';
import { Event } from '../../../../base/common/event.js';
import { JsonRpcError } from '../../../../base/common/jsonRpcProtocol.js';
import { DisposableStore } from '../../../../base/common/lifecycle.js';
import { join } from '../../../../base/common/path.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { EngineErrorCode, EngineMethod, IEngineEvent } from '../../../common/engine/engineProtocol.js';
import { INewTask, ITask, TaskState, TaskStatus } from '../../../common/engine/engineTask.js';
import { IAgentAdapter, IAgentRun, IAgentSession } from '../../../node/engine/engineAdapter.js';
import { AgentRunner } from '../../../node/engine/engineAgentRunner.js';
import { AuditLog } from '../../../node/engine/engineAudit.js';
import { EngineClient } from '../../../node/engine/engineClient.js';
import { EngineDatabase } from '../../../node/engine/engineDatabase.js';
import { EngineEvents } from '../../../node/engine/engineEvents.js';
import { git } from '../../../node/engine/engineGit.js';
import { IEngineLog } from '../../../node/engine/engineLog.js';
import { getEnginePaths } from '../../../node/engine/enginePaths.js';
import { PolicyGate } from '../../../node/engine/enginePolicyGate.js';
import { EngineProcess } from '../../../node/engine/engineProcess.js';
import { AfterWork, DEFAULT_LIMITS, endWithoutPullRequest, IEngineLimits, Scheduler } from '../../../node/engine/engineScheduler.js';
import { openEngineStore } from '../../../node/engine/engineStore.js';
import { EngineTasks, TaskError } from '../../../node/engine/engineTasks.js';
import { IWorktree, WorktreePool } from '../../../node/engine/engineWorktrees.js';
import { FakeAdapter, FakeStep, IFakeAdapterOptions } from './fakeAdapter.js';
import { isolateGit } from './testGit.js';

const SECRET = 'ghp' + '_' + 'a1B2c3D4'.repeat(5);
const NO_LIMITS: IEngineLimits = { total: Infinity, agents: {} };
const WAIT_FOR_CHECKS: AfterWork = async () => ({ state: 'waiting_ci' });

/** An agent that can really pause. */
class PausingAdapter extends FakeAdapter {
	readonly calls: string[] = [];

	override start(run: IAgentRun): IAgentSession {
		const session = super.start(run);
		return {
			events: session.events,
			stop: () => session.stop(),
			pause: async () => { this.calls.push('pause'); },
			resume: async () => { this.calls.push('resume'); },
		};
	}
}

/** Hands out worktrees only when the test says so, as with a slow network. */
class SlowWorktrees extends WorktreePool {
	readonly asked = new DeferredPromise<void>();
	readonly open = new DeferredPromise<void>();

	override async acquire(taskId: number): Promise<IWorktree> {
		void this.asked.complete();
		await this.open.p;
		return super.acquire(taskId);
	}
}

suite('YORU engine scheduler', function () {
	this.timeout(60_000);

	let folder: string;
	let repo: string;
	/** Another computer, or GitHub's merge button. */
	let elsewhere: string;
	let database: EngineDatabase;
	let events: EngineEvents;
	let tasks: EngineTasks;
	let worktrees: WorktreePool;
	let scheduler: Scheduler;
	let schedulers: Scheduler[];
	let errors: string[];
	let restoreGit: () => void;
	const log: IEngineLog = { info: () => { }, warn: message => errors.push(message), error: (message, error) => errors.push(`${message}: ${error}`) };

	// Before the check for leaks, which must find everything disposed.
	teardown(async () => {
		await Promise.all(schedulers.map(each => each.shutdown()));
		disposables.clear();
		await database.close();
		restoreGit();
		await fs.promises.rm(folder, { recursive: true, force: true });
	});

	const store = ensureNoDisposablesAreLeakedInTestSuite();
	const disposables = new DisposableStore();

	setup(async () => {
		restoreGit = isolateGit();
		folder = await fs.promises.realpath(await fs.promises.mkdtemp(join(os.tmpdir(), 'yoru-tasks-')));
		repo = join(folder, 'app');
		elsewhere = join(folder, 'elsewhere');
		errors = [];
		schedulers = [];

		const remote = join(folder, 'remote.git');
		await git(folder, ['init', '--quiet', '--bare', '--initial-branch=trunk', remote]);
		await git(folder, ['clone', '--quiet', remote, elsewhere]);
		await git(elsewhere, ['switch', '--quiet', '--create', 'trunk']);
		await pushToDefaultBranch('README.md');
		await git(folder, ['clone', '--quiet', remote, repo]);

		const paths = getEnginePaths(join(folder, 'engine'));
		await fs.promises.mkdir(paths.dataDir);
		database = await openEngineStore(paths.databaseFile, log);
		events = disposables.add(new EngineEvents());
		tasks = disposables.add(new EngineTasks(database, events));
		worktrees = new WorktreePool(paths.worktreesDir, database, log);
	});

	async function pushToDefaultBranch(file: string): Promise<void> {
		await fs.promises.writeFile(join(elsewhere, file), file);
		await git(elsewhere, ['add', file]);
		await git(elsewhere, ['commit', '--quiet', '-m', `add ${file}`]);
		await git(elsewhere, ['push', '--quiet', 'origin', 'trunk']);
	}

	function start(adapters: IAgentAdapter | IAgentAdapter[], limits = NO_LIMITS, afterWork: AfterWork = endWithoutPullRequest): Scheduler {
		const paths = getEnginePaths(join(folder, 'engine'));
		const audit = new AuditLog(database);
		const runner = new AgentRunner(paths.runsDir, new PolicyGate(paths, audit, log), audit, log);
		scheduler = disposables.add(new Scheduler({ tasks, worktrees, runner, log }, Array.isArray(adapters) ? adapters : [adapters], limits, afterWork));
		schedulers.push(scheduler);
		scheduler.start();
		return scheduler;
	}

	async function add(title: string, options: Partial<INewTask> = {}): Promise<number> {
		return (await scheduler.add({ repo, title, prompt: `Do ${title}.`, type: 'feat', ...options })).id;
	}

	function happened(): IEngineEvent[] {
		return Array.from({ length: events.cursor.seq }, (_, index) => JSON.parse(events.get(index + 1)!));
	}

	/** The states that a task had, in order. */
	function history(id: number): TaskState[] {
		return happened().flatMap(({ type, payload }) => type === 'task.changed' && payload.taskId === id ? [payload.state] : []);
	}

	/** Resolves as soon as the condition is true. It can only become true with an event. */
	async function until(condition: () => boolean): Promise<void> {
		while (!condition()) {
			await Event.toPromise(events.onDidAppend);
		}
	}

	async function reaches(id: number, state: TaskState): Promise<ITask> {
		await until(() => history(id).at(-1) === state);
		return tasks.get(id);
	}

	/** Resolves when the agent of a task runs, for the given time. */
	function agentWorks(id: number, time = 1): Promise<void> {
		return until(() => happened().filter(({ type, payload }) => type === 'run.event' && payload.taskId === id && payload.event.type === 'session').length >= time);
	}

	/** A step that ends when {@link letGo} is called with the same name. */
	function waitForFile(name: string): FakeStep {
		return { run: `until [ -e '${join(folder, name)}' ]; do sleep 0.02; done` };
	}

	function letGo(name: string): Promise<void> {
		return fs.promises.writeFile(join(folder, name), '');
	}

	/** An agent whose steps for each task wait for a file with the title of the task. */
	function patient(options?: IFakeAdapterOptions): FakeAdapter {
		return new FakeAdapter(run => [waitForFile(/^Do (.*)\.$/.exec(run.prompt)?.[1] ?? 'continue')], options);
	}

	async function states(): Promise<Record<string, TaskState>> {
		return Object.fromEntries((await tasks.list()).map(task => [task.title, task.state]));
	}

	async function merge(id: number): Promise<void> {
		assert.ok(await tasks.move(id, 'waiting_ci', { state: 'merging' }));
		assert.ok(await tasks.move(id, 'merging', { state: 'merged' }));
	}

	function refused(message: string | RegExp): (error: unknown) => boolean {
		return error => {
			assert.ok(error instanceof TaskError, String(error));
			if (typeof message === 'string') {
				assert.strictEqual(error.message, message);
			} else {
				assert.match(error.message, message);
			}
			return true;
		};
	}

	suite('the path of a task', () => {

		test('runs the agent in its own worktree, and stores and streams everything that happens', async () => {
			const adapter = new FakeAdapter([
				{ write: 'login.txt' },
				{ event: { type: 'message', text: `Done. The token is ${SECRET}.` } },
				{ event: { type: 'usage', tokensIn: 10, tokensOut: 20, cost: 0.5 } },
			]);
			start(adapter);
			const id = await add('Add a login page', { model: 'small', batch: 'monday', trackerRef: 'APP-1' });
			const task = await reaches(id, 'stopped');

			const worktree = join(folder, 'engine', 'worktrees', '1', '1', 'app');
			assert.deepStrictEqual(JSON.parse(JSON.stringify(task)), {
				id, repo, title: 'Add a login page', type: 'feat', dependsOn: [], batch: 'monday', trackerRef: 'APP-1', model: 'small', state: 'stopped',
				reason: `The agent is done. This engine cannot open pull requests yet, so the work stays on the branch feat/add-a-login-page in ${worktree}.`,
				paused: false, branch: 'feat/add-a-login-page', worktree, createdAt: task.createdAt,
			});
			assert.strictEqual(await fs.promises.readFile(join(worktree, 'login.txt'), 'utf8'), 'login.txt');
			assert.deepStrictEqual(adapter.runs.map(({ mode, cwd, prompt, model, resume }) => ({ mode, cwd, prompt, model, resume })),
				[{ mode: 'work', cwd: worktree, prompt: 'Do Add a login page.', model: 'small', resume: undefined }]);

			assert.deepStrictEqual(happened().map(({ type, payload }) => type === 'run.event' ? payload.event.type : type === 'task.changed' ? payload.state : type),
				['task.added', 'queued', 'running', 'run.started', 'session', 'file_write', 'message', 'usage', 'done', 'stopped']);
			// The database has the same events, and no secret.
			const rows = await database.all<{ type: string; payload: string; task_id: number }>('SELECT type, payload, task_id FROM events ORDER BY seq');
			assert.deepStrictEqual(rows.map(row => ({ type: row.type, payload: JSON.parse(row.payload) })), happened().map(({ type, payload }) => ({ type, payload })));
			assert.ok(rows.every(row => row.task_id === id));
			assert.ok(!JSON.stringify(rows).includes(SECRET));

			const run = (await database.get<Record<string, unknown>>('SELECT * FROM runs'))!;
			assert.deepStrictEqual([run.task_id, run.kind, run.agent, run.model, run.exit, run.tokens_in, run.tokens_out, run.cost], [id, 'work', 'acp:fake', 'small', '0', 10, 20, 0.5]);
			assert.ok(run.session_id && run.started_at && run.ended_at);
			assert.deepStrictEqual(errors, []);
		});

		test('a task that cannot go on fails with the reason', async () => {
			let afterWork: () => Promise<TaskStatus> = () => Promise.reject(new Error('GitHub is on fire.'));
			start([
				new FakeAdapter([]),
				new FakeAdapter([{ event: { type: 'error', problem: 'signed_out', message: 'Sign in first.' } }, { exit: 1 }], { id: 'claude' }),
			], NO_LIMITS, () => afterWork());

			assert.strictEqual((await reaches(await add('One'), 'failed')).reason, 'GitHub is on fire.');
			assert.strictEqual((await reaches(await add('Two', { agent: 'claude' }), 'failed')).reason, 'Sign in first.');
			afterWork = async () => ({ state: 'waiting_ci' });
			await fs.promises.rename(join(folder, 'remote.git'), join(folder, 'gone.git'));
			assert.match((await reaches(await add('Three'), 'failed')).reason!, /^git fetch failed in /);
			assert.strictEqual(errors.length, 2); // with the details, for the engine's log
		});

		test('a very long text is cut, so that clients can still read the events', async () => {
			start(new FakeAdapter([{ run: 'true' }]));
			const id = await add('One');
			await reaches(id, 'stopped');
			await tasks.addRunEvent(id, 1, { type: 'output', text: 'x'.repeat(1024 * 1024 + 5) });
			const last = happened().at(-1)!;
			assert.ok(last.type === 'run.event' && last.payload.event.type === 'output');
			assert.match(last.payload.event.text, /^x{1048576} \(5 more characters\)$/);
		});
	});

	suite('adding', () => {

		test('finds the repository and its default branch from any folder in it', async () => {
			start(new FakeAdapter([]));
			await fs.promises.mkdir(join(repo, 'src'));
			await git(repo, ['worktree', 'add', '--quiet', '--detach', join(folder, 'linked')]);
			for (const path of [repo, join(repo, 'src'), join(folder, 'linked')]) {
				assert.strictEqual((await scheduler.add({ repo: path, title: 'T', prompt: 'P', type: 'fix' })).repo, repo);
			}
			assert.deepStrictEqual((await database.all<object>('SELECT path, remote, default_branch FROM repos')).map(row => ({ ...row })),
				[{ path: repo, remote: join(folder, 'remote.git'), default_branch: 'trunk' }]);
		});

		test('tasks with the same batch name share the batch', async () => {
			start(patient());
			for (const batch of ['a', 'b', 'a']) {
				await add('T', { batch });
			}
			assert.deepStrictEqual((await tasks.list()).map(task => task.batch), ['a', 'b', 'a']);
			assert.strictEqual((await database.all('SELECT * FROM batches')).length, 2);
		});

		test('refuses what cannot work, and leaves nothing behind', async () => {
			start(new FakeAdapter([]));
			await assert.rejects(add('T', { agent: 'codex' }), refused('This engine has no agent "codex".'));
			await assert.rejects(add('T', { dependsOn: [7], batch: 'b' }), refused('Task 7 does not exist, so no task can depend on it.'));
			await assert.rejects(add('T', { dependsOn: [1] }), refused('Task 1 does not exist, so no task can depend on it.')); // itself
			await assert.rejects(add('T', { repo: 'app' }), refused('The path of the repository must be absolute: app'));
			await assert.rejects(add('T', { repo: folder }), refused(/^Cannot use the repository: .*not a git repository/));
			await assert.rejects(add('T', { repo: join(folder, 'missing') }), refused(/^Cannot use the repository: /));
			const empty = join(folder, 'empty');
			await git(folder, ['init', '--quiet', empty]);
			await assert.rejects(add('T', { repo: empty }), refused(/^Cannot use the repository: .*origin/));
			assert.deepStrictEqual([await tasks.list(), await database.all('SELECT * FROM batches')], [[], []]);

			start([]);
			await assert.rejects(add('T'), refused('This engine has no agent that could do the task.'));
		});

		test('a secret in a task reaches neither the database nor the agent', async () => {
			const adapter = new FakeAdapter([]);
			start(adapter);
			await reaches(await add('One', { prompt: `Use ${SECRET}.` }), 'stopped');
			assert.strictEqual(adapter.runs[0].prompt, 'Use [secret].');
		});
	});

	suite('limits', () => {

		test('the defaults are the ones in the spec', () => {
			assert.deepStrictEqual(DEFAULT_LIMITS, { total: 4, agents: { agy: 2, opencode: 3, claude: 2 } });
		});

		test('at most so many agents of each kind and in total; the others are queued', async () => {
			start([patient({ id: 'claude' }), patient({ id: 'agy' })], { total: 3, agents: { claude: 1, agy: 3 } });
			for (const title of ['c1', 'c2', 'a1', 'a2', 'a3']) {
				await add(title, { agent: title.startsWith('c') ? 'claude' : 'agy' });
			}
			// c2 waits for its agent and does not hold up a1 and a2. a3 waits for the total.
			await Promise.all([1, 3, 4].map(id => agentWorks(id)));
			assert.deepStrictEqual(await states(), { c1: 'running', c2: 'queued', a1: 'running', a2: 'running', a3: 'queued' });

			await letGo('a1');
			await agentWorks(5); // not c2, whose agent is still busy
			assert.deepStrictEqual(await states(), { c1: 'running', c2: 'queued', a1: 'stopped', a2: 'running', a3: 'running' });

			await letGo('c1');
			await agentWorks(2);
			assert.deepStrictEqual(await states(), { c1: 'stopped', c2: 'running', a1: 'stopped', a2: 'running', a3: 'running' });
		});

		test('an agent without a limit has only the total one', async () => {
			start(patient(), { total: 2, agents: { claude: 1 } });
			for (const title of ['1', '2', '3']) {
				await add(title);
			}
			await Promise.all([agentWorks(1), agentWorks(2)]);
			assert.deepStrictEqual(await states(), { 1: 'running', 2: 'running', 3: 'queued' });
		});

		test('a task that waits for its checks uses no slot', async () => {
			start(new FakeAdapter([]), { total: 1, agents: {} }, WAIT_FOR_CHECKS);
			for (const title of ['1', '2', '3']) {
				await add(title);
			}
			await until(() => [1, 2, 3].every(id => history(id).at(-1) === 'waiting_ci'));
		});

		test('two tasks that finish together free two slots, and the next ones start once', async () => {
			const adapter = new FakeAdapter([waitForFile('go')]);
			start(adapter, { total: 2, agents: {} }, WAIT_FOR_CHECKS);
			for (const title of ['1', '2', '3', '4', '5', '6']) {
				await add(title);
			}
			await Promise.all([agentWorks(1), agentWorks(2)]);
			assert.strictEqual(adapter.runs.length, 2);
			await letGo('go');
			await until(() => [1, 2, 3, 4, 5, 6].every(id => history(id).at(-1) === 'waiting_ci'));

			for (const id of [1, 2, 3, 4, 5, 6]) {
				assert.deepStrictEqual(history(id), ['queued', 'running', 'waiting_ci']);
			}
			assert.strictEqual(adapter.runs.length, 6);
			assert.strictEqual(new Set(adapter.runs.map(run => run.cwd)).size, 6);
			let [running, most] = [0, 0];
			for (const { type, payload } of happened()) {
				if (type === 'task.changed') {
					running += payload.state === 'running' ? 1 : payload.state === 'waiting_ci' ? -1 : 0;
					most = Math.max(most, running);
				}
			}
			assert.deepStrictEqual([running, most, errors], [0, 2, []]);
		});
	});

	suite('dependencies', () => {

		test('a task starts when everything it depends on is merged, from the latest default branch', async () => {
			const adapter = new FakeAdapter([]);
			start(adapter, NO_LIMITS, WAIT_FOR_CHECKS);
			const [one, two] = [await add('One'), await add('Two')];
			const last = await add('Last', { dependsOn: [one, two, one] });
			assert.deepStrictEqual((await tasks.get(last)).dependsOn, [one, two]);

			await Promise.all([reaches(one, 'waiting_ci'), reaches(two, 'waiting_ci')]);
			await merge(one);
			assert.strictEqual((await tasks.get(last)).state, 'waiting');
			await pushToDefaultBranch('merged.txt');
			await merge(two);
			const { worktree } = await reaches(last, 'waiting_ci');

			assert.deepStrictEqual(history(last), ['queued', 'running', 'waiting_ci']);
			assert.strictEqual(adapter.runs.at(-1)!.cwd, worktree);
			await fs.promises.access(join(worktree!, 'merged.txt'));
		});

		test('when a task ends without a pull request, everything that waits for it is stopped and says why', async () => {
			start(new FakeAdapter([waitForFile('go'), { exit: 1 }]));
			await add('One');
			await add('Two', { dependsOn: [1] });
			await add('Three', { dependsOn: [2] });
			await letGo('go');
			await reaches(3, 'stopped');
			assert.deepStrictEqual((await tasks.list()).map(task => task.reason), [
				'The fake agent failed (exit code 1) and did not say why.',
				'It depends on task 1, which failed without a pull request.',
				'It depends on task 2, which was stopped without a pull request.',
			]);

			const late = await add('Four', { dependsOn: [1] });
			assert.strictEqual((await reaches(late, 'stopped')).reason, 'It depends on task 1, which failed without a pull request.');
			assert.deepStrictEqual(history(late), ['stopped']);
		});
	});

	suite('stop', () => {

		test('ends the agent, keeps its work and gives the slot to the next task', async () => {
			start(new FakeAdapter(run => run.prompt === 'Do One.' ? [{ write: 'half.txt' }, { hang: true }] : []), { total: 1, agents: {} });
			await add('One');
			await add('Two');
			await until(() => happened().some(({ type, payload }) => type === 'run.event' && payload.event.type === 'file_write'));

			const stopped = await scheduler.stop(1);
			assert.deepStrictEqual([stopped.state, stopped.reason], ['stopped', 'You stopped it.']);
			await fs.promises.access(join(stopped.worktree!, 'half.txt'));
			assert.ok((await database.get<{ ended_at: string }>('SELECT ended_at FROM runs WHERE task_id = 1'))!.ended_at);
			await reaches(2, 'stopped');
			assert.deepStrictEqual(history(1), ['queued', 'running', 'stopped']);
		});

		test('works in every state, and says so when the task is over', async () => {
			start(patient(), { total: 1, agents: {} }, WAIT_FOR_CHECKS);
			const [checks, running, queued] = [await add('checks'), await add('running'), await add('queued')];
			const waiting = await add('waiting', { dependsOn: [running] });
			await letGo('checks');
			await reaches(checks, 'waiting_ci');
			await agentWorks(running);
			for (const id of [waiting, queued, running, checks]) {
				assert.strictEqual((await scheduler.stop(id)).state, 'stopped');
				await assert.rejects(scheduler.stop(id), refused(`Task ${id} is stopped already.`));
			}
			await assert.rejects(scheduler.stop(99), refused('Task 99 does not exist.'));
			assert.deepStrictEqual([history(waiting), history(queued)], [['stopped'], ['queued', 'stopped']]);
		});

		test('does not wait for a worktree that takes long', async () => {
			const slow = worktrees = new SlowWorktrees(join(folder, 'engine', 'worktrees'), database, log);
			const adapter = new FakeAdapter([]);
			start(adapter);
			await add('One');
			await slow.asked.p;
			assert.strictEqual((await scheduler.stop(1)).state, 'stopped');
			assert.strictEqual(adapter.runs.length, 0);

			// Git still finishes its work, and the next run uses it.
			await scheduler.retry(1);
			await slow.open.complete(undefined);
			await until(() => adapter.runs.length === 1);
			assert.strictEqual((await reaches(1, 'stopped')).branch, 'feat/one');
		});

		test('two at once, and one together with the end of the agent, leave one result', async () => {
			start(patient());
			await add('One');
			await agentWorks(1);
			const both = await Promise.allSettled([scheduler.stop(1), scheduler.stop(1)]);
			assert.deepStrictEqual(both.map(result => result.status), ['fulfilled', 'rejected']);

			await add('Two');
			await agentWorks(2);
			const [, stopped] = await Promise.all([letGo('Two'), scheduler.stop(2)]);
			assert.strictEqual(stopped.state, 'stopped');
			assert.deepStrictEqual([history(1), history(2), errors], [['queued', 'running', 'stopped'], ['queued', 'running', 'stopped'], []]);
		});
	});

	suite('pause and resume', () => {

		test('an agent that cannot pause is ended, and goes on with its conversation later', async () => {
			const adapter = patient();
			start(adapter, { total: 1, agents: {} });
			await add('One');
			await add('Two');
			await agentWorks(1);

			const paused = await scheduler.pause(1);
			assert.deepStrictEqual([paused.state, paused.paused], ['running', true]);
			assert.strictEqual((await scheduler.pause(1)).paused, true); // nothing more happens
			const run = (await database.get<{ session_id: string; ended_at: string | null }>('SELECT * FROM runs'))!;
			assert.ok(run.ended_at, 'the process is gone');
			assert.strictEqual((await tasks.get(2)).state, 'queued', 'it keeps its slot');

			assert.strictEqual((await scheduler.resume(1)).paused, false);
			await agentWorks(1, 2);
			await assert.rejects(scheduler.resume(1), refused('Task 1 is not paused.'));
			await letGo('continue');
			await reaches(1, 'stopped');

			const [first, second] = adapter.runs;
			assert.deepStrictEqual([first.resume, second.resume, second.cwd], [undefined, run.session_id, first.cwd]);
			assert.match(second.prompt, /^You were interrupted\./);
			assert.deepStrictEqual(happened().flatMap(({ type, payload }) => type === 'task.changed' && payload.taskId === 1 ? [`${payload.state} ${payload.paused}`] : []),
				['queued false', 'running false', 'running true', 'running false', 'stopped false']);
		});

		test('an agent that can pause stays alive', async () => {
			const adapter = new PausingAdapter([waitForFile('One')]);
			start(adapter);
			await add('One');
			await agentWorks(1);
			await scheduler.pause(1);
			await scheduler.resume(1);
			assert.deepStrictEqual(adapter.calls, ['pause', 'resume']);
			await letGo('One');
			await reaches(1, 'stopped');
			assert.strictEqual(adapter.runs.length, 1);
		});

		test('a paused task can be stopped', async () => {
			for (const [id, adapter] of [[1, patient()], [2, new PausingAdapter([{ hang: true }])]] as const) {
				start(adapter);
				await add('One');
				await agentWorks(id);
				await scheduler.pause(id);
				const stopped = await scheduler.stop(id);
				assert.deepStrictEqual([stopped.state, stopped.reason, stopped.paused], ['stopped', 'You stopped it.', false]);
				await scheduler.shutdown();
			}
		});

		test('a pause before the agent has started holds it back', async () => {
			const slow = worktrees = new SlowWorktrees(join(folder, 'engine', 'worktrees'), database, log);
			const adapter = new FakeAdapter([]);
			start(adapter);
			await add('One');
			await slow.asked.p;
			assert.strictEqual((await scheduler.pause(1)).paused, true);
			await slow.open.complete(undefined);
			await worktrees.acquire(1); // waits for the one before
			assert.strictEqual(adapter.runs.length, 0);
			await scheduler.resume(1);
			await reaches(1, 'stopped');
			assert.deepStrictEqual(adapter.runs.map(run => [run.prompt, run.resume]), [['Do One.', undefined]]);
		});

		test('resuming right after pausing continues the work, at any moment of the start', async () => {
			const adapter = patient();
			start(adapter);
			await add('One');
			for (let round = 0; round < 5; round++) {
				await until(() => happened().filter(({ type }) => type === 'run.started').length > round);
				await scheduler.pause(1);
				await scheduler.resume(1);
			}
			await letGo('One');
			await letGo('continue');
			assert.match((await reaches(1, 'stopped')).reason!, /^The agent is done\./);
			assert.deepStrictEqual(errors, []);
		});

		test('only a task that an agent works on can be paused', async () => {
			const finishing = new DeferredPromise<void>();
			const finish = new DeferredPromise<void>();
			start(patient(), { total: 1, agents: {} }, async () => {
				void finishing.complete();
				await finish.p;
				return { state: 'waiting_ci' };
			});
			await add('One');
			await add('Two');
			await agentWorks(1);
			await assert.rejects(scheduler.pause(2), refused('Task 2 is queued. Only a task that an agent works on can be paused.'));
			await letGo('One');
			await finishing.p;
			await assert.rejects(scheduler.pause(1), refused('The agent of task 1 is done already.'));
			await finish.complete();
			await reaches(1, 'waiting_ci');
			await assert.rejects(scheduler.pause(1), refused('Task 1 is waiting_ci. Only a task that an agent works on can be paused.'));
		});

		test('resume continues a task that was stopped or failed, with the same agent and model', async () => {
			const claude = new FakeAdapter(run => run.resume ? [] : [{ hang: true }], { id: 'claude' });
			start([new FakeAdapter([]), claude]);
			await add('One', { agent: 'claude', model: 'small' });
			await agentWorks(1);
			await scheduler.stop(1);
			await database.run(`UPDATE tasks SET agent_hint = NULL, model_hint = NULL`);

			assert.strictEqual((await scheduler.resume(1)).reason, undefined);
			await until(() => history(1).filter(state => state === 'stopped').length === 2);
			assert.deepStrictEqual(history(1), ['queued', 'running', 'stopped', 'waiting', 'queued', 'running', 'stopped']);
			const [first, second] = claude.runs;
			const sessions = (await database.all<{ session_id: string }>('SELECT session_id FROM runs')).map(run => run.session_id);
			assert.deepStrictEqual([second.resume, second.model, second.cwd, sessions[1]], [sessions[0], 'small', first.cwd, sessions[0]]);
		});

		test('resume needs a conversation', async () => {
			const broken = new FakeAdapter([]);
			broken.start = () => { throw new Error('It is broken.'); };
			start(broken);
			await add('One');
			assert.strictEqual((await reaches(1, 'failed')).reason, 'The run was ended: It is broken.');
			await assert.rejects(scheduler.resume(1), refused('Task 1 has no conversation to continue. Retry it instead.'));
			assert.strictEqual((await tasks.get(1)).state, 'failed');
		});
	});

	suite('retry', () => {

		test('starts a new conversation in the same worktree, with the work that is there', async () => {
			let steps: FakeStep[] = [{ write: 'half.txt' }, { exit: 1 }];
			const adapter = new FakeAdapter(() => steps);
			start(adapter, NO_LIMITS, WAIT_FOR_CHECKS);
			await add('One');
			await reaches(1, 'failed');
			steps = [{ run: 'test -e half.txt' }];
			await scheduler.retry(1);
			const task = await reaches(1, 'waiting_ci');
			assert.strictEqual(task.reason, undefined);
			assert.deepStrictEqual(adapter.runs.map(run => [run.prompt, run.resume, run.cwd]), [['Do One.', undefined, task.worktree], ['Do One.', undefined, task.worktree]]);
			assert.ok(happened().some(({ type, payload }) => type === 'run.event' && payload.event.type === 'command' && payload.event.exitCode === 0));
		});

		test('a retry after a resume does not continue the old conversation', async () => {
			const adapter = new FakeAdapter([{ exit: 1 }]);
			start(adapter);
			await add('One');
			for (const [times, how] of [[1, 'resume'], [2, 'retry']] as const) {
				await until(() => history(1).filter(state => state === 'failed').length === times);
				await scheduler[how](1);
			}
			await until(() => history(1).filter(state => state === 'failed').length === 3);
			assert.deepStrictEqual(adapter.runs.map(run => !!run.resume), [false, true, false]);
		});

		test('is only for tasks that failed or were stopped, and happens once', async () => {
			start(patient());
			await add('One');
			await agentWorks(1);
			await assert.rejects(scheduler.retry(1), refused('Task 1 is running. Only a task that failed or was stopped can start again.'));
			await scheduler.stop(1);
			const both = await Promise.allSettled([scheduler.retry(1), scheduler.retry(1)]);
			assert.deepStrictEqual(both.map(result => result.status), ['fulfilled', 'rejected']);
		});
	});

	test('when the engine stops, its agents end, and the next engine goes on with the queue', async () => {
		start(patient(), { total: 1, agents: {} });
		await add('One');
		await add('Two');
		await agentWorks(1);
		await scheduler.shutdown();
		assert.deepStrictEqual((await tasks.list()).map(task => [task.state, task.reason]),
			[['stopped', 'The engine was stopped while the task was running. Resume it to continue.'], ['queued', undefined]]);

		start(patient());
		await agentWorks(2);
		assert.strictEqual((await tasks.get(1)).state, 'stopped', 'nothing resumes by itself');
		await scheduler.resume(1);
		await agentWorks(1, 2);
	});

	test('a client can add a task, follow it and control it', async () => {
		const adapter = patient();
		const engine = await EngineProcess.start(join(folder, 'other'), [adapter]);
		try {
			const client = store.add(await EngineClient.connect(engine.paths.socketFile, 'test'));
			const received: IEngineEvent[] = [];
			store.add(client.onDidReceiveEvent(event => received.push(event)));
			const receives = async (condition: (event: IEngineEvent) => boolean) => {
				while (!received.some(condition)) {
					await Event.toPromise(client.onDidReceiveEvent);
				}
			};
			await client.subscribe();

			const { id: taskId } = await client.request('tasks.add', { repo, title: 'One', prompt: 'Do One.', type: 'feat' });
			await receives(({ type, payload }) => type === 'run.event' && payload.event.type === 'session');
			assert.deepStrictEqual(await client.request('tasks.pause', { taskId }), (await client.request('tasks.list', undefined))[0]);
			assert.strictEqual((await client.request('tasks.resume', { taskId })).paused, false);
			assert.strictEqual((await client.request('tasks.stop', { taskId })).state, 'stopped');
			assert.strictEqual((await client.request('tasks.retry', { taskId })).reason, undefined);

			const code = (error: unknown) => error instanceof JsonRpcError ? error.code : error;
			await assert.rejects(client.request('tasks.retry', { taskId: 9 }), error => code(error) === EngineErrorCode.TaskRefused && (error as Error).message === 'Task 9 does not exist.');
			const task = { repo, title: 'T', prompt: 'P', type: 'feat' };
			for (const [method, params] of [
				['tasks.stop', {}], ['tasks.stop', { taskId: '1' }], ['tasks.stop', undefined],
				['tasks.add', { ...task, prompt: undefined }], ['tasks.add', { ...task, title: ' ' }], ['tasks.add', { ...task, dependsOn: 1 }], ['tasks.add', { ...task, model: 5 }],
			] as [EngineMethod, never][]) {
				await assert.rejects(client.request(method, params), error => code(error) === EngineErrorCode.InvalidParams, JSON.stringify(params));
			}
			await receives(({ type, payload }) => type === 'run.event' && payload.runId === 3 && payload.event.type === 'session');
		} finally {
			await engine.stop('test');
		}
		assert.strictEqual(adapter.runs.at(-1)!.resume, undefined); // the retry
	});
});
