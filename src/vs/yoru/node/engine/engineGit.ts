/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFile } from 'child_process';

export class GitError extends Error {
	/** @param exitCode `undefined` when git did not end by itself, or never started. */
	constructor(message: string, readonly exitCode: number | undefined) {
		super(message);
	}
}

/**
 * Variables that point git at another repository than the folder it is given. They are set when the
 * engine was started from a git hook, for example. From `git rev-parse --local-env-vars`.
 */
const REPOSITORY_VARIABLES = [
	'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_COMMON_DIR', 'GIT_CONFIG', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS', 'GIT_DIR',
	'GIT_GRAFT_FILE', 'GIT_IMPLICIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_NO_REPLACE_OBJECTS', 'GIT_OBJECT_DIRECTORY', 'GIT_PREFIX',
	'GIT_REPLACE_REF_BASE', 'GIT_SHALLOW_FILE', 'GIT_WORK_TREE',
];

/** A copy of an environment in which git uses the repository of the folder it runs in. */
export function withoutRepository(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
	const env = { ...environment };
	for (const name of REPOSITORY_VARIABLES) {
		delete env[name];
	}
	return env;
}

/** In milliseconds, for commands that talk to the remote. */
export const GIT_NETWORK_TIMEOUT = 5 * 60 * 1000;

/**
 * Runs git in a folder and gives what it printed. It never asks for a password: nobody would see it.
 *
 * Hooks of the repository do not run. An agent could have written them, and the engine would run them
 * outside the agent's limits. A failing one would also make a finished command look failed. The same goes
 * for the program in `core.fsmonitor`, and for remotes whose address is a program (`ext::`).
 *
 * @param timeout In milliseconds. For commands that use the network, which can hang.
 * @throws {GitError}
 */
export function git(folder: string, args: readonly string[], timeout = 0): Promise<string> {
	const env: NodeJS.ProcessEnv = { ...withoutRepository(process.env), GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' };
	return new Promise((resolve, reject) => {
		const child = execFile('git', ['-C', folder, '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'protocol.ext.allow=never', ...args], { env, timeout, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
			if (!error) {
				resolve(stdout);
				return;
			}
			const reason = error.code === 'ENOENT' ? 'git was not found; install it or add it to the PATH'
				: error.killed && timeout ? `no answer after ${timeout / 1000} seconds`
					: stderr.trim() || error.message;
			reject(new GitError(withoutCredentials(`git ${args[0]} failed in ${folder}: ${reason}`), typeof error.code === 'number' ? error.code : undefined));
		});
		child.stdin?.end();
	});
}

/** Whether everything in `commit` is also in `of`. */
export async function isAncestor(folder: string, commit: string, of: string): Promise<boolean> {
	try {
		await git(folder, ['merge-base', '--is-ancestor', commit, of]);
		return true;
	} catch (error) {
		if (error instanceof GitError && error.exitCode === 1) {
			return false;
		}
		throw error;
	}
}

/** Git repeats the address of a remote in its messages, and some addresses have a token in them. */
export function withoutCredentials(text: string): string {
	return text.replace(/(\w:\/\/)[^\s/]+@/g, '$1');
}
