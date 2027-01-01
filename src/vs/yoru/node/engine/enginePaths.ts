/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as os from 'os';
import { join } from '../../../base/common/path.js';

/**
 * The files the engine keeps in its data folder. One data folder belongs to at most one running engine.
 */
export interface IEnginePaths {
	readonly dataDir: string;
	/** Held locked by the running engine; its content is never used. */
	readonly lockFile: string;
	/** Says which engine is running. Only information: {@link lockFile} decides. */
	readonly infoFile: string;
	/** Tasks, runs, events and the audit log. */
	readonly databaseFile: string;
	/** Where clients connect. */
	readonly socketFile: string;
	readonly logFile: string;
	/** The worktrees that tasks work in. */
	readonly worktreesDir: string;
	/** One folder for each run that is going on, with the settings of its agent. */
	readonly runsDir: string;
}

/**
 * The data folder used when none is given. A run from source gets its own, as Code-OSS does for its data.
 */
export function getDefaultEngineDataDir(isDev: boolean, homeDir: string = os.homedir()): string {
	return join(homeDir, isDev ? '.yoru-dev' : '.yoru', 'engine');
}

export function getEnginePaths(dataDir: string): IEnginePaths {
	return {
		dataDir,
		lockFile: join(dataDir, 'engine.lock'),
		infoFile: join(dataDir, 'engine.json'),
		databaseFile: join(dataDir, 'engine.db'),
		socketFile: join(dataDir, 'engine.sock'),
		logFile: join(dataDir, 'logs', 'engine.log'),
		worktreesDir: join(dataDir, 'worktrees'),
		runsDir: join(dataDir, 'runs'),
	};
}
