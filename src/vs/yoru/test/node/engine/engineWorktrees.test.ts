/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import { join } from '../../../../base/common/path.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { EngineDatabase } from '../../../node/engine/engineDatabase.js';
import { git, GitError } from '../../../node/engine/engineGit.js';
import { IEngineLog } from '../../../node/engine/engineLog.js';
import { openEngineStore } from '../../../node/engine/engineStore.js';
import { WorktreePool } from '../../../node/engine/engineWorktrees.js';

const NOW = '2026-01-01T00:00:00.000Z';

/** Not the settings of whoever runs the tests: they may sign commits or run hooks. */
const GIT_ENVIRONMENT = {
	GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
	GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
};

suite('YORU engine worktrees', function () {
	ensureNoDisposablesAreLeakedInTestSuite();
	this.timeout(60_000);

	let folder: string;
	let remote: string;
	/** The user's own checkout. */
	let repo: string;
	/** Another computer, or GitHub's merge button. */
	let elsewhere: string;
	let database: EngineDatabase;
	let pool: WorktreePool;
	let warnings: string[];
	let environment: NodeJS.ProcessEnv;
	const log: IEngineLog = { info: () => { }, warn: message => warnings.push(message), error: message => warnings.push(message) };

	setup(async () => {
		environment = { ...process.env };
		Object.assign(process.env, GIT_ENVIRONMENT);
		folder = await fs.promises.realpath(await fs.promises.mkdtemp(join(os.tmpdir(), 'yoru-worktrees-')));
		[remote, repo, elsewhere] = ['remote.git', 'app', 'elsewhere'].map(name => join(folder, name));
		warnings = [];

		await git(folder, ['init', '--quiet', '--bare', '--initial-branch=main', remote]);
		await git(folder, ['clone', '--quiet', remote, elsewhere]);
		await git(elsewhere, ['switch', '--quiet', '--create', 'main']);
		await commit(elsewhere, '.gitignore', 'node_modules\n');
		await git(elsewhere, ['push', '--quiet', 'origin', 'main']);
		await git(folder, ['clone', '--quiet', remote, repo]);

		database = await openEngineStore(join(folder, 'engine.db'), log);
		await database.run(`INSERT INTO repos (path, default_branch) VALUES (?, 'main')`, repo);
		pool = new WorktreePool(join(folder, 'worktrees'), database, log);
	});

	teardown(async () => {
		for (const name of Object.keys(GIT_ENVIRONMENT)) {
			if (environment[name] === undefined) {
				delete process.env[name];
			} else {
				process.env[name] = environment[name];
			}
		}
		await database.close();
		await fs.promises.rm(folder, { recursive: true, force: true });
	});

	async function addTask(title: string, type = 'feat'): Promise<number> {
		return (await database.run(`INSERT INTO tasks (repo_id, title, prompt, type, state, created_at) VALUES (1, ?, 'P', ?, 'queued', ?)`, title, type, NOW)).lastId;
	}

	/** Commits one file, and gives the commit. */
	async function commit(path: string, file: string, content = file): Promise<string> {
		await fs.promises.writeFile(join(path, file), content);
		await git(path, ['add', file]);
		await git(path, ['commit', '--quiet', '-m', `add ${file}`]);
		return head(path);
	}

	async function head(path: string): Promise<string> {
		return (await git(path, ['rev-parse', 'HEAD'])).trim();
	}

	async function branchOf(path: string): Promise<string> {
		return (await git(path, ['branch', '--show-current'])).trim();
	}

	/** What GitHub's "Squash and merge" does: one new commit on main, unrelated to the branch's own. */
	async function squashMerge(branch: string): Promise<void> {
		await git(elsewhere, ['fetch', '--quiet', 'origin']);
		await git(elsewhere, ['merge', '--quiet', '--squash', `origin/${branch}`]);
		await git(elsewhere, ['commit', '--quiet', '-m', `squash ${branch}`]);
		await git(elsewhere, ['push', '--quiet', 'origin', 'main']);
	}

	async function worktreeInDatabase(taskId: number): Promise<string | null> {
		return (await database.get<{ worktree: string | null }>('SELECT worktree FROM tasks WHERE id = ?', taskId))!.worktree;
	}

	test('a new worktree has its own branch from the latest default branch', async () => {
		const latest = await commit(elsewhere, 'new.txt');
		await git(elsewhere, ['push', '--quiet', 'origin', 'main']);
		await git(repo, ['config', 'remote.origin.fetch', '+refs/heads/other:refs/remotes/origin/other']); // a clone of one branch
		const before = await head(repo);
		const taskId = await addTask('Add a login page');

		const worktree = await pool.acquire(taskId);

		assert.deepStrictEqual(worktree, { path: join(folder, 'worktrees', '1', '1', 'app'), branch: 'feat/add-a-login-page' });
		assert.deepStrictEqual([await branchOf(worktree.path), await head(worktree.path)], [worktree.branch, latest]);
		assert.deepStrictEqual(await database.get('SELECT worktree AS path, branch FROM tasks'), worktree);
		// It must not follow main: a plain "git push" would then go there.
		await assert.rejects(git(worktree.path, ['rev-parse', '@{upstream}']), GitError);
		// The user's own checkout is untouched.
		assert.deepStrictEqual([await branchOf(repo), await head(repo), await git(repo, ['status', '--porcelain'])], ['main', before, '']);
	});

	test('a returned worktree is used again, with its ignored files', async () => {
		const first = await pool.acquire(await addTask('One'));
		await fs.promises.mkdir(join(first.path, 'node_modules'));
		await fs.promises.writeFile(join(first.path, 'node_modules', 'installed'), '');
		assert.deepStrictEqual(await pool.release(1), { released: true });
		assert.strictEqual(await worktreeInDatabase(1), null);

		const latest = await commit(elsewhere, 'new.txt');
		await git(elsewhere, ['push', '--quiet', 'origin', 'main']);
		const second = await pool.acquire(await addTask('Two'));

		assert.deepStrictEqual(second, { path: first.path, branch: 'feat/two' });
		assert.strictEqual(await head(second.path), latest);
		await fs.promises.access(join(second.path, 'node_modules', 'installed'));
		assert.deepStrictEqual(warnings, []);
	});

	test('two tasks at once get different worktrees and branches', async () => {
		const spare = await pool.acquire(await addTask('Spare'));
		await pool.release(1);
		const tasks = [await addTask('Same'), await addTask('Same')];

		const [first, second] = await Promise.all(tasks.map(task => pool.acquire(task)));

		assert.deepStrictEqual([first.branch, second.branch], ['feat/same', 'feat/same-2']);
		assert.strictEqual(first.path, spare.path);
		assert.notStrictEqual(second.path, first.path);
	});

	test('a task that asks again gets the same worktree, as it left it', async () => {
		const taskId = await addTask('One');
		const [first, again] = await Promise.all([pool.acquire(taskId), pool.acquire(taskId)]);
		assert.deepStrictEqual(again, first);
		await fs.promises.writeFile(join(first.path, 'half-done.txt'), 'work');
		assert.deepStrictEqual(await pool.acquire(taskId), first);
		assert.strictEqual(await fs.promises.readFile(join(first.path, 'half-done.txt'), 'utf8'), 'work');
	});

	test('a worktree with uncommitted changes stays with its task', async () => {
		const { path } = await pool.acquire(await addTask('One'));
		await git(repo, ['config', 'status.showUntrackedFiles', 'no']); // must not hide the file
		await fs.promises.writeFile(join(path, 'new.txt'), 'work');

		assert.deepStrictEqual(await pool.release(1, await head(path)), { released: false, reason: 'It has uncommitted changes.' });

		assert.strictEqual(await worktreeInDatabase(1), path);
		assert.notStrictEqual((await pool.acquire(await addTask('Two'))).path, path);
		assert.strictEqual(await fs.promises.readFile(join(path, 'new.txt'), 'utf8'), 'work');
	});

	test('a worktree with unmerged commits stays with its task', async () => {
		const { path, branch } = await pool.acquire(await addTask('One'));
		const pushed = await commit(path, 'pushed.txt');
		const kept = { released: false, reason: 'It has commits that are neither merged nor in a pull request that is over.' };
		assert.deepStrictEqual(await pool.release(1), kept);

		const later = await commit(path, 'later.txt'); // after the pull request was merged
		assert.deepStrictEqual(await pool.release(1, pushed), kept);

		assert.deepStrictEqual([await worktreeInDatabase(1), await branchOf(path), await head(path)], [path, branch, later]);
	});

	test('a squash-merged pull request counts as merged', async () => {
		const { path, branch } = await pool.acquire(await addTask('One'));
		const work = await commit(path, 'work.txt');
		await git(path, ['push', '--quiet', 'origin', branch]);
		await squashMerge(branch);
		await git(repo, ['fetch', '--quiet', 'origin']);

		assert.deepStrictEqual(await pool.release(1, work), { released: true });

		const next = await pool.acquire(await addTask('Two'));
		assert.strictEqual(next.path, path);
		assert.strictEqual(await fs.promises.readFile(join(path, 'work.txt'), 'utf8'), 'work.txt'); // from main
	});

	test('a pull request that somebody else pushed to and closed: the worktree goes back, the branch stays', async () => {
		const { path, branch } = await pool.acquire(await addTask('One'));
		const work = await commit(path, 'work.txt');
		await git(path, ['push', '--quiet', 'origin', branch]);
		await git(elsewhere, ['fetch', '--quiet', 'origin']);
		await git(elsewhere, ['switch', '--quiet', branch]);
		const last = await commit(elsewhere, 'review.txt');
		await git(elsewhere, ['push', '--quiet', 'origin', branch]);

		assert.deepStrictEqual(await pool.release(1, last), { released: true });

		assert.strictEqual(await branchOf(path), '');
		assert.strictEqual((await git(repo, ['rev-parse', branch])).trim(), work);
	});

	test('a pull request commit that cannot be read keeps the worktree', async () => {
		const { path } = await pool.acquire(await addTask('One'));
		await commit(path, 'work.txt');
		assert.strictEqual((await pool.release(1, '1'.repeat(40))).released, false);
		assert.strictEqual(await worktreeInDatabase(1), path);
	});

	test('a worktree in the middle of a rebase stays with its task', async () => {
		const { path } = await pool.acquire(await addTask('One'));
		await commit(path, 'work.txt');
		await assert.rejects(git(path, ['rebase', '--force-rebase', '--exec', 'false', 'HEAD~1']), GitError);
		assert.strictEqual(await git(path, ['status', '--porcelain']), '');

		const result = await pool.release(1, await head(path));
		assert.ok(!result.released);
		assert.match(result.reason, /rebas/);
		assert.strictEqual(await worktreeInDatabase(1), path);
	});

	test('a free worktree that somebody worked in, or locked, is left alone', async () => {
		const paths: string[] = [];
		for (const title of ['One', 'Two', 'Three']) {
			paths.push((await pool.acquire(await addTask(title))).path);
		}
		await Promise.all([1, 2, 3].map(id => pool.release(id)));
		await fs.promises.writeFile(join(paths[0], 'new.txt'), 'work');
		const own = await commit(paths[1], 'work.txt');
		await git(repo, ['worktree', 'lock', '--reason', 'mine', paths[2]]);

		const { path } = await pool.acquire(await addTask('Four'));

		assert.strictEqual(path, join(folder, 'worktrees', '1', '4', 'app'));
		assert.strictEqual(await fs.promises.readFile(join(paths[0], 'new.txt'), 'utf8'), 'work');
		assert.strictEqual(await head(paths[1]), own);
		assert.deepStrictEqual(warnings.length, 2);
	});

	test('a missing free worktree is not used, nor is its number', async () => {
		const { path } = await pool.acquire(await addTask('One'));
		await pool.release(1);
		await fs.promises.rm(join(folder, 'worktrees', '1', '1'), { recursive: true });
		assert.strictEqual((await pool.acquire(await addTask('Two'))).path, path.replace('/1/app', '/2/app'));
	});

	test('a missing worktree of a task is made again from its branch', async () => {
		const taskId = await addTask('One');
		const worktree = await pool.acquire(taskId);
		const work = await commit(worktree.path, 'work.txt');
		await fs.promises.rm(worktree.path, { recursive: true });

		assert.deepStrictEqual(await pool.acquire(taskId), worktree);
		assert.deepStrictEqual([await branchOf(worktree.path), await head(worktree.path)], [worktree.branch, work]);

		await fs.promises.rm(worktree.path, { recursive: true });
		assert.deepStrictEqual(await pool.release(taskId), { released: true });
	});

	test('a worktree without its .git file never leads to a repository around it', async () => {
		await git(folder, ['init', '--quiet', '--initial-branch=home']);
		await git(folder, ['commit', '--quiet', '--allow-empty', '-m', 'the home folder is in git']);
		const { path } = await pool.acquire(await addTask('One'));
		await fs.promises.rm(join(path, '.git'));
		assert.deepStrictEqual(await pool.release(1), { released: true });

		assert.notStrictEqual((await pool.acquire(await addTask('Two'))).path, path);
		assert.strictEqual(await branchOf(folder), 'home');
		await fs.promises.access(join(path, '.gitignore'));
	});

	test('branch names: only safe characters, and a number when taken here or on the remote', async () => {
		await git(repo, ['branch', 'feat/here']);
		await git(repo, ['branch', 'feat/folder/below']);
		await git(elsewhere, ['push', '--quiet', 'origin', 'main:refs/heads/feat/there', 'main:refs/heads/feat/there-2']);
		const branches: string[] = [];
		for (const [title, type] of [
			['Here', 'feat'], ['there', 'feat'], ['Folder', 'feat'],
			['--force  Café: "$(rm)" ../..', 'fix'], ['အကောင့်', 'fix'], ['x', '--'], ['long '.repeat(20), 'docs'],
		]) {
			branches.push((await pool.acquire(await addTask(title, type))).branch);
		}
		assert.deepStrictEqual(branches, [
			'feat/here-2', 'feat/there-3', 'feat/folder-2',
			'fix/force-cafe-rm', 'fix/task-5', 'task/x', 'docs/long-long-long-long-long-long-long-long',
		]);
	});

	test('when the remote cannot be reached, nothing is taken', async () => {
		await fs.promises.rename(remote, `${remote}.away`);
		const taskId = await addTask('One');
		await assert.rejects(pool.acquire(taskId), /git fetch failed/);
		assert.strictEqual(await worktreeInDatabase(taskId), null);
		await fs.promises.rename(`${remote}.away`, remote);
		assert.strictEqual((await pool.acquire(taskId)).branch, 'feat/one');
	});

	test('hooks of the repository do not run', async () => {
		const ran = join(folder, 'hook-ran');
		await fs.promises.writeFile(join(repo, '.git', 'hooks', 'post-checkout'), `#!/bin/sh\ntouch '${ran}'\nexit 1\n`, { mode: 0o755 });

		const { path } = await pool.acquire(await addTask('One'));
		await pool.release(1);

		assert.deepStrictEqual(await pool.acquire(await addTask('Two')), { path, branch: 'feat/two' });
		assert.deepStrictEqual(warnings, []);
		await assert.rejects(fs.promises.access(ran), /ENOENT/);
	});

	test('an unknown task is refused', async () => {
		await assert.rejects(pool.acquire(99), /Task 99 does not exist/);
	});

	test('git: ignores variables that point to another repository, and hides credentials', async () => {
		process.env['GIT_DIR'] = join(folder, 'nowhere');
		try {
			assert.strictEqual(await branchOf(repo), 'main');
		} finally {
			delete process.env['GIT_DIR'];
		}
		await assert.rejects(git(repo, ['switch', 'https://user:secret@example.invalid/x']), (error: Error) =>
			error instanceof GitError && !error.message.includes('secret') && error.message.includes('https://example.invalid/x'));
	});
});
