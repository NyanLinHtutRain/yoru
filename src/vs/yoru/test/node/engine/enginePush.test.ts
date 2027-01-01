/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import { join } from '../../../../base/common/path.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { AuditLog } from '../../../node/engine/engineAudit.js';
import { EngineDatabase } from '../../../node/engine/engineDatabase.js';
import { git, GitError } from '../../../node/engine/engineGit.js';
import { IEngineLog } from '../../../node/engine/engineLog.js';
import { getEnginePaths } from '../../../node/engine/enginePaths.js';
import { PolicyGate } from '../../../node/engine/enginePolicyGate.js';
import { pushBranch, PushResult } from '../../../node/engine/enginePush.js';
import { openEngineStore } from '../../../node/engine/engineStore.js';
import { isolateGit } from './testGit.js';

suite('YORU engine push', function () {
	ensureNoDisposablesAreLeakedInTestSuite();
	this.timeout(60_000);

	let folder: string;
	let remote: string;
	let repo: string;
	let elsewhere: string;
	let database: EngineDatabase;
	let gate: PolicyGate;
	let restoreGit: () => void;
	const log: IEngineLog = { info: () => { }, warn: () => { }, error: () => { } };

	setup(async () => {
		restoreGit = isolateGit();
		folder = await fs.promises.realpath(await fs.promises.mkdtemp(join(os.tmpdir(), 'yoru-push-')));
		[remote, repo, elsewhere] = ['remote.git', 'app', 'elsewhere'].map(name => join(folder, name));
		await git(folder, ['init', '--quiet', '--bare', '--initial-branch=main', remote]);
		await git(folder, ['clone', '--quiet', remote, elsewhere]);
		await git(elsewhere, ['switch', '--quiet', '--create', 'main']);
		await commit(elsewhere, 'a.txt');
		await git(elsewhere, ['push', '--quiet', 'origin', 'main']);
		await git(folder, ['clone', '--quiet', remote, repo]);
		await git(repo, ['switch', '--quiet', '--create', 'feat/x']);
		const paths = getEnginePaths(folder);
		database = await openEngineStore(paths.databaseFile, log);
		gate = new PolicyGate(paths, new AuditLog(database), log);
	});

	teardown(async () => {
		restoreGit();
		await database.close();
		await fs.promises.rm(folder, { recursive: true, force: true });
	});

	async function commit(path: string, file: string, content = file): Promise<string> {
		await fs.promises.mkdir(join(path, file, '..'), { recursive: true });
		await fs.promises.writeFile(join(path, file), content);
		await git(path, ['add', '--force', file]);
		await git(path, ['commit', '--quiet', '-m', `add ${file}`]);
		return (await git(path, ['rev-parse', 'HEAD'])).trim();
	}

	function push(branch = 'feat/x'): Promise<PushResult> {
		return pushBranch(gate, { taskId: 1, worktree: repo, branch, defaultBranch: 'main' });
	}

	async function onRemote(ref = 'refs/heads/feat/x'): Promise<string> {
		return (await git(remote, ['for-each-ref', '--format=%(objectname)', ref])).trim();
	}

	async function assertDenied(rule: string, reason?: RegExp): Promise<void> {
		const before = await git(remote, ['for-each-ref']);
		const result = await push();
		assert.ok(!result.pushed && result.rule === rule, JSON.stringify(result));
		if (reason) {
			assert.match(result.reason, reason);
		}
		assert.strictEqual(await git(remote, ['for-each-ref']), before);
	}

	test('pushes a branch, and new commits on it, and records both', async () => {
		const first = await commit(repo, 'b.txt');
		assert.deepStrictEqual(await push(), { pushed: true, commit: first });
		const second = await commit(repo, 'c.txt');
		assert.deepStrictEqual(await push(), { pushed: true, commit: second });
		assert.strictEqual(await onRemote(), second);
		const rows = await database.all<{ actor: string; action: string; target: string; detail: string }>('SELECT actor, action, target, detail FROM audit');
		assert.deepStrictEqual(rows, [first, second].map(commit => ({ actor: 'engine', action: 'push', target: 'feat/x', detail: JSON.stringify({ commit, allowed: true }) })));
	});

	test('refuses the default branch', async () => {
		await git(repo, ['switch', '--quiet', 'main']);
		await commit(repo, 'b.txt');
		const before = await onRemote('refs/heads/main');
		const result = await push('main');
		assert.ok(!result.pushed && result.rule === 'push_default_branch');
		assert.strictEqual(await onRemote('refs/heads/main'), before);
	});

	test('refuses to lose commits after an amend', async () => {
		await commit(repo, 'b.txt');
		assert.ok((await push()).pushed);
		await git(repo, ['commit', '--quiet', '--amend', '-m', 'other']);
		await assertDenied('force_push');
	});

	test('refuses to lose commits that somebody else pushed', async () => {
		await commit(repo, 'b.txt');
		assert.ok((await push()).pushed);
		await git(elsewhere, ['fetch', '--quiet']);
		await git(elsewhere, ['switch', '--quiet', 'feat/x']);
		await commit(elsewhere, 'theirs.txt');
		await git(elsewhere, ['push', '--quiet', 'origin', 'feat/x']);
		await commit(repo, 'mine.txt');
		await assertDenied('force_push');
	});

	test('refuses a secret file', async () => {
		await commit(repo, 'config/.env', 'A=1');
		await assertDenied('secret_files', /config\/\.env/);
	});

	test('refuses a secret file that a later commit deleted or renamed', async () => {
		await commit(repo, 'server.pem');
		await git(repo, ['mv', 'server.pem', 'notes.txt']);
		await git(repo, ['commit', '--quiet', '-m', 'rename']);
		await assertDenied('secret_files', /server\.pem/);
	});

	test('refuses a secret file that only a merge commit added', async () => {
		await commit(repo, 'b.txt');
		await commit(elsewhere, 'c.txt');
		await git(elsewhere, ['push', '--quiet', 'origin', 'main']);
		await git(repo, ['fetch', '--quiet']);
		await git(repo, ['merge', '--quiet', '--no-commit', 'origin/main']);
		await fs.promises.writeFile(join(repo, 'id_rsa'), 'x');
		await git(repo, ['add', 'id_rsa']);
		await git(repo, ['commit', '--quiet', '-m', 'merge']);
		await assertDenied('secret_files', /id_rsa/);
	});

	test('does not mind secret files that the default branch already has', async () => {
		await commit(elsewhere, '.env.example');
		await git(elsewhere, ['push', '--quiet', 'origin', 'main']);
		await commit(repo, 'b.txt');
		await git(repo, ['fetch', '--quiet']);
		await git(repo, ['merge', '--quiet', '-m', 'merge', 'origin/main']);
		assert.ok((await push()).pushed);
	});

	test('goes by the remote, not by what the agent did to the local branches', async () => {
		const key = await commit(repo, 'server.pem');
		await git(repo, ['update-ref', 'refs/remotes/origin/main', key]);
		await git(repo, ['update-ref', 'refs/heads/main', key]);
		await assertDenied('secret_files');
	});

	test('pushes nothing but the branch, whatever the settings say', async () => {
		await commit(repo, 'b.txt');
		await git(repo, ['tag', '-a', 'v1', '-m', 'v1']);
		for (const [name, value] of [['push.followTags', 'true'], ['push.default', 'matching'], ['remote.origin.push', '+refs/heads/*:refs/heads/*'], ['core.fsmonitor', `touch "${folder}/ran"; false`]]) {
			await git(repo, ['config', name, value]);
		}
		assert.ok((await push()).pushed);
		assert.strictEqual(await git(remote, ['for-each-ref', '--format=%(refname)']), 'refs/heads/feat/x\nrefs/heads/main\n');
		assert.ok(!fs.existsSync(join(folder, 'ran')));
	});

	test('runs no program that the address of the remote names', async () => {
		await commit(repo, 'b.txt');
		await git(repo, ['config', 'protocol.ext.allow', 'always']);
		await git(repo, ['remote', 'set-url', 'origin', `ext::touch ${folder}/ran`]);
		await assert.rejects(push(), GitError);
		assert.ok(!fs.existsSync(join(folder, 'ran')));
	});

	test('pushes nothing when the audit log cannot be written', async () => {
		await commit(repo, 'b.txt');
		gate = new PolicyGate(getEnginePaths(folder), new AuditLog({ run: async () => { throw new Error('disk full'); } } as unknown as EngineDatabase), log);
		await assertDenied('not_recorded');
	});
});
