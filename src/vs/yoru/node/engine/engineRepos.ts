/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { git, GIT_NETWORK_TIMEOUT, withoutCredentials } from './engineGit.js';

export interface IRepoFacts {
	/** The address of `origin`, without a password or token. */
	readonly remote: string;
	readonly defaultBranch: string;
}

/**
 * The main folder of the repository that a folder is in, also when that folder is one of its worktrees.
 * So a repository is the same one wherever the user is in it.
 * @throws {GitError}
 */
export async function findRepo(folder: string): Promise<string> {
	return (await git(folder, ['worktree', 'list', '--porcelain', '-z'])).split('\0')[0].slice('worktree '.length);
}

/**
 * Asks the remote, because what the clone knows about the default branch can be old or missing.
 * @throws {GitError}
 */
export async function readRepoFacts(repo: string): Promise<IRepoFacts> {
	const remote = withoutCredentials((await git(repo, ['remote', 'get-url', 'origin'])).trim());
	const head = await git(repo, ['ls-remote', '--symref', 'origin', 'HEAD'], GIT_NETWORK_TIMEOUT);
	const defaultBranch = /^ref: refs\/heads\/(.+)\tHEAD$/m.exec(head)?.[1];
	if (!defaultBranch) {
		throw new Error(`${remote} does not say which branch is its default branch. It may be empty.`);
	}
	return { remote, defaultBranch };
}
