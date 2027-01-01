/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { PolicyDecision } from '../../common/engine/enginePolicy.js';
import { git, GIT_NETWORK_TIMEOUT, GitError, isAncestor } from './engineGit.js';
import { PolicyGate } from './enginePolicyGate.js';

export interface IPushRequest {
	readonly taskId: number;
	readonly worktree: string;
	readonly branch: string;
	readonly defaultBranch: string;
}

/** `commit` is what was pushed. */
export type PushResult = { readonly pushed: true; readonly commit: string } | { readonly pushed: false } & Extract<PolicyDecision, { allowed: false }>;

const REMOTE = 'origin';

/**
 * Pushes a task's branch, if the {@link PolicyGate} allows it. The only way for the engine to push.
 *
 * What is checked is what is pushed: one commit, by its id. What the branch does in the meantime does
 * not matter.
 *
 * @throws {GitError} if git fails, for example without a network
 */
export async function pushBranch(gate: PolicyGate, request: IPushRequest): Promise<PushResult> {
	const { taskId, worktree, branch, defaultBranch } = request;
	const commit = (await git(worktree, ['rev-parse', '--verify', '--end-of-options', `refs/heads/${branch}^{commit}`])).trim();

	// From the remote itself: an agent can move the branches that git remembers of it.
	const [base, previous] = await Promise.all([remoteCommit(worktree, defaultBranch), remoteCommit(worktree, branch)]);
	if (!base) {
		throw new Error(`${REMOTE} has no branch ${defaultBranch}.`);
	}
	await git(worktree, ['fetch', '--no-tags', '--no-write-fetch-head', REMOTE, base], GIT_NETWORK_TIMEOUT);

	const decision = await gate.push({
		taskId, branch, defaultBranch, commit,
		files: await changedFiles(worktree, base, commit),
		losesCommits: previous !== undefined && !await contains(worktree, commit, previous),
	});
	if (!decision.allowed) {
		return { pushed: false, ...decision };
	}
	// The user's settings must not add tags or submodules to it. Without "+" and --force, git refuses to lose commits.
	await git(worktree, ['push', '--no-follow-tags', '--recurse-submodules=no', REMOTE, `${commit}:refs/heads/${branch}`], GIT_NETWORK_TIMEOUT);
	return { pushed: true, commit };
}

async function remoteCommit(worktree: string, branch: string): Promise<string | undefined> {
	const line = await git(worktree, ['ls-remote', REMOTE, `refs/heads/${branch}`], GIT_NETWORK_TIMEOUT);
	return line.split('\t')[0] || undefined;
}

/** In each commit on its own. For a merge (`-c`), only what is in none of its parents. */
async function changedFiles(worktree: string, base: string, commit: string): Promise<string[]> {
	const output = await git(worktree, ['log', '-z', '-c', '--format=', '--name-only', '--no-renames', '--diff-filter=d', '--no-ext-diff', `${base}..${commit}`]);
	return [...new Set(output.split('\0').map(name => name.replace(/^\n+/, '')).filter(name => name))];
}

async function contains(worktree: string, commit: string, other: string): Promise<boolean> {
	try {
		return await isAncestor(worktree, other, commit);
	} catch (error) {
		if (error instanceof GitError) {
			return false; // somebody else pushed a commit that is not here
		}
		throw error;
	}
}
