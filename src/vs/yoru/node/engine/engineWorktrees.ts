/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from 'fs';
import { SequencerByKey } from '../../../base/common/async.js';
import { basename, dirname, join, sep } from '../../../base/common/path.js';
import { Promises } from '../../../base/node/pfs.js';
import { ISqlAccess } from './engineDatabase.js';
import { git, GitError } from './engineGit.js';
import { IEngineLog } from './engineLog.js';

export interface IWorktree {
	readonly path: string;
	readonly branch: string;
}

/** Why a worktree did not go back to the pool, for the user. */
export type WorktreeRelease = { readonly released: true } | { readonly released: false; readonly reason: string };

interface ITaskRow {
	readonly id: number;
	readonly type: string;
	readonly title: string;
	readonly branch: string | null;
	readonly worktree: string | null;
	readonly repo_id: number;
	readonly repo_path: string;
	readonly default_branch: string;
}

const REMOTE = 'origin';
const NETWORK_TIMEOUT = 5 * 60 * 1000;

/**
 * Gives each task its own git worktree, and uses worktrees again when their tasks are over.
 *
 * - `tasks.worktree` says who has which worktree. One that no task has is free.
 * - {@link release} is the only way back into the pool. It checks that no work gets lost, then parks
 *   the worktree on the default branch. {@link acquire} still checks every free worktree itself, for
 *   what happened to it in between.
 * - The pool never deletes a worktree, a branch or a file. Ignored files, such as installed
 *   dependencies, stay for the next task.
 */
export class WorktreePool {
	/** One operation at a time per repository, so two tasks never get the same worktree or branch. */
	private readonly sequencer = new SequencerByKey<number>();

	/** @param folder Where the worktrees go: `<folder>/<id of the repo>/<number>/<name of the repo>`. */
	constructor(
		private readonly folder: string,
		private readonly database: ISqlAccess,
		private readonly log: IEngineLog,
	) { }

	/**
	 * The task's worktree, on its own new branch from the latest default branch. A task that already
	 * has one gets the same one again, as it left it.
	 */
	acquire(taskId: number): Promise<IWorktree> {
		return this.inRepo(taskId, async task => {
			if (task.worktree && task.branch) {
				return this.reopen(task, task.worktree, task.branch);
			}
			const tracking = `refs/remotes/${REMOTE}/${task.default_branch}`;
			await git(task.repo_path, ['fetch', '--no-tags', '--no-write-fetch-head', REMOTE, `+refs/heads/${task.default_branch}:${tracking}`], NETWORK_TIMEOUT);
			const base = (await git(task.repo_path, ['rev-parse', '--verify', tracking])).trim();
			const branch = await this.newBranchName(task);

			const poolFolder = join(this.folder, String(task.repo_id));
			await fs.promises.mkdir(poolFolder, { recursive: true });
			const pool = await fs.promises.realpath(poolFolder); // as git spells it
			const worktrees = await this.list(task.repo_path, pool);
			const path = await this.reuse(worktrees, base, branch) ?? await this.create(task.repo_path, pool, worktrees, base, branch);

			await this.database.run('UPDATE tasks SET worktree = ?, branch = ? WHERE id = ?', path, branch, task.id);
			return { path, branch };
		});
	}

	/**
	 * Gives the task's worktree back, unless that could lose work: then the task keeps it.
	 *
	 * @param pullRequestHead The last commit of the task's pull request, once that is merged or closed.
	 * After a squash merge, git alone cannot tell that the commits were merged.
	 */
	release(taskId: number, pullRequestHead?: string): Promise<WorktreeRelease> {
		return this.inRepo(taskId, async task => {
			const path = task.worktree;
			if (path && await isWorktree(path)) {
				const reason = await this.whyKeep(task, path, pullRequestHead);
				if (reason) {
					this.log.warn(`task ${task.id} keeps its worktree ${path}: ${reason}`);
					return { released: false, reason };
				}
			}
			await this.database.run('UPDATE tasks SET worktree = NULL WHERE id = ?', task.id);
			return { released: true };
		});
	}

	private async inRepo<T>(taskId: number, body: (task: ITaskRow) => Promise<T>): Promise<T> {
		const { repo_id } = await this.load(taskId);
		return this.sequencer.queue(repo_id, async () => body(await this.load(taskId)));
	}

	private async load(taskId: number): Promise<ITaskRow> {
		const task = await this.database.get<ITaskRow>(`
			SELECT tasks.id, type, title, branch, worktree, repo_id, repos.path AS repo_path, default_branch
			FROM tasks JOIN repos ON repos.id = repo_id WHERE tasks.id = ?`, taskId);
		if (!task) {
			throw new Error(`Task ${taskId} does not exist.`);
		}
		return task;
	}

	private async reopen(task: ITaskRow, path: string, branch: string): Promise<IWorktree> {
		if (!await isWorktree(path)) {
			this.log.warn(`the worktree ${path} of task ${task.id} is missing; making it again from ${branch}`);
			await git(task.repo_path, ['worktree', 'add', '--force', path, branch]); // force: git still has it in its list
		}
		return { path, branch };
	}

	/** `<type>/<title>`, with a number when that branch exists here or on the remote. */
	private async newBranchName(task: ITaskRow): Promise<string> {
		const type = toBranchPart(task.type) || 'task';
		const name = `${type}/${toBranchPart(task.title) || `task-${task.id}`}`;
		const [local, remote] = await Promise.all([
			git(task.repo_path, ['for-each-ref', '--format=%(refname)', `refs/heads/${type}/`]),
			git(task.repo_path, ['ls-remote', '--heads', REMOTE, `refs/heads/${type}/*`], NETWORK_TIMEOUT),
		]);
		// macOS does not tell `Feat/x` from `feat/x`, and `feat/x/y` leaves no room for `feat/x`.
		const taken = `${local}\n${remote}`.toLowerCase().split('\n').map(line => line.slice(line.indexOf('refs/heads/') + 'refs/heads/'.length));
		const isTaken = (candidate: string) => taken.some(branch => branch === candidate || branch.startsWith(`${candidate}/`));
		let candidate = name;
		for (let number = 2; isTaken(candidate); number++) {
			candidate = `${name}-${number}`;
		}
		return candidate;
	}

	/** The worktrees of the pool that git knows, also those whose folder is missing. */
	private async list(repo: string, pool: string): Promise<{ readonly path: string; readonly locked: boolean }[]> {
		const entries = (await git(repo, ['worktree', 'list', '--porcelain', '-z'])).split('\0\0');
		return entries
			.map(entry => entry.split('\0'))
			.map(lines => ({
				path: lines[0].slice('worktree '.length),
				locked: lines.some(line => line === 'locked' || line.startsWith('locked ')),
			}))
			.filter(({ path }) => path.startsWith(pool + sep));
	}

	private async reuse(worktrees: readonly { readonly path: string; readonly locked: boolean }[], base: string, branch: string): Promise<string | undefined> {
		const taken = new Set((await this.database.all<{ worktree: string }>('SELECT worktree FROM tasks WHERE worktree IS NOT NULL')).map(row => row.worktree));
		for (const { path, locked } of worktrees) {
			if (locked || taken.has(path) || !await isWorktree(path)) {
				continue;
			}
			try {
				if (!await isClean(path) || !await isAncestor(path, 'HEAD', base)) {
					this.log.warn(`not using the free worktree ${path}: it has uncommitted changes or unmerged commits`);
					continue;
				}
				await git(path, ['switch', '--no-track', '--create', branch, base]);
				return path;
			} catch (error) {
				if (!(error instanceof GitError)) {
					throw error;
				}
				this.log.warn(`not using the free worktree ${path}: ${error.message}`);
			}
		}
		return undefined;
	}

	private async create(repo: string, pool: string, worktrees: readonly { readonly path: string }[], base: string, branch: string): Promise<string> {
		// Above every number that is on the disk or in git's list, so nothing is ever overwritten.
		const used = [...await fs.promises.readdir(pool), ...worktrees.map(({ path }) => basename(dirname(path)))];
		const number = Math.max(0, ...used.map(Number).filter(Number.isInteger)) + 1;
		const path = join(pool, String(number), basename(repo));
		await git(repo, ['worktree', 'add', '--no-track', '-b', branch, path, base]);
		return path;
	}

	/** Parks the worktree on the default branch, or says why that could lose work. */
	private async whyKeep(task: ITaskRow, path: string, pullRequestHead: string | undefined): Promise<string | undefined> {
		try {
			if (!await isClean(path)) {
				return 'It has uncommitted changes.';
			}
			const tracking = `refs/remotes/${REMOTE}/${task.default_branch}`;
			if (!await isAncestor(path, 'HEAD', tracking) && !(pullRequestHead && await this.isInPullRequest(path, pullRequestHead))) {
				return 'It has commits that are neither merged nor in a pull request that is over.';
			}
			await git(path, ['switch', '--detach', tracking]); // its branch stays, with its commits
			return undefined;
		} catch (error) {
			if (error instanceof GitError) { // for example in the middle of a rebase
				return error.message;
			}
			throw error;
		}
	}

	private async isInPullRequest(path: string, head: string): Promise<boolean> {
		try {
			// Somebody else may have pushed the last commit.
			await git(path, ['cat-file', '-e', `${head}^{commit}`]).catch(() =>
				git(path, ['fetch', '--no-tags', '--no-write-fetch-head', REMOTE, head], NETWORK_TIMEOUT));
			return await isAncestor(path, 'HEAD', head);
		} catch (error) {
			this.log.warn(`cannot read the pull request's commit ${head}: ${error instanceof Error ? error.message : error}`);
			return false;
		}
	}
}

/**
 * Without its `.git` file, git would look for a repository in the folders above, and change that one:
 * some people keep their home folder in git.
 */
function isWorktree(path: string): Promise<boolean> {
	return Promises.exists(join(path, '.git'));
}

/** Untracked files count as changes, ignored ones do not, whatever the user's git settings say. */
async function isClean(path: string): Promise<boolean> {
	return !await git(path, ['status', '--porcelain', '--untracked-files=normal', '--ignore-submodules=none']);
}

async function isAncestor(path: string, commit: string, of: string): Promise<boolean> {
	try {
		await git(path, ['merge-base', '--is-ancestor', commit, of]);
		return true;
	} catch (error) {
		if (error instanceof GitError && error.exitCode === 1) {
			return false;
		}
		throw error;
	}
}

function toBranchPart(text: string): string {
	return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
		.replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '');
}
