/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

const ENVIRONMENT: Readonly<Record<string, string>> = {
	GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1',
	GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
};

/**
 * Makes git ignore the settings of whoever runs the tests: they may sign commits or run hooks.
 * @returns a function that puts the environment back
 */
export function isolateGit(): () => void {
	const before = Object.keys(ENVIRONMENT).map(name => [name, process.env[name]] as const);
	Object.assign(process.env, ENVIRONMENT);
	return () => {
		for (const [name, value] of before) {
			if (value === undefined) {
				delete process.env[name];
			} else {
				process.env[name] = value;
			}
		}
	};
}
