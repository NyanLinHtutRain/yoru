/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from 'fs';
import { dirname } from '../../../base/common/path.js';
import { EngineLock } from './engineLock.js';
import { EngineLog, IEngineLog } from './engineLog.js';
import { getEnginePaths, IEnginePaths } from './enginePaths.js';

export interface IEngineInfo {
	readonly pid: number;
	/** ISO 8601 */
	readonly startedAt: string;
}

export class EngineAlreadyRunningError extends Error {
	constructor(readonly dataDir: string, readonly pid: number | undefined) {
		super(`The YORU engine is already running${pid === undefined ? '' : ` (pid ${pid})`} for ${dataDir}.`);
	}
}

/**
 * A running engine: the owner of its data folder and of everything the engine runs. Knows nothing
 * about signals or exit codes; see `engineMain.ts` for those.
 */
export class EngineProcess {

	/**
	 * @throws {EngineAlreadyRunningError} when another engine uses this data folder.
	 */
	static async start(dataDir: string): Promise<EngineProcess> {
		const paths = getEnginePaths(dataDir);
		createPrivateFolder(dataDir);

		const lock = await EngineLock.tryAcquire(paths.lockFile);
		if (!lock) {
			throw new EngineAlreadyRunningError(dataDir, readEngineInfo(paths.infoFile)?.pid);
		}

		// Only the owner of the lock may touch the other files.
		let log: EngineLog | undefined;
		try {
			log = new EngineLog(paths.logFile);
			const previous = readEngineInfo(paths.infoFile);
			if (previous) {
				log.warn(`the previous engine (pid ${previous.pid}, started ${previous.startedAt}) did not stop cleanly`);
			}
			writeEngineInfo(paths.infoFile, { pid: process.pid, startedAt: new Date().toISOString() });
			log.info(`engine started (pid ${process.pid}, node ${process.versions.node}, data ${dataDir})`);
			if (isOpenToOthers(dataDir)) {
				log.warn(`other users of this computer can open ${dataDir}; run "chmod 700" on it`);
			}
			return new EngineProcess(paths, lock, log);
		} catch (error) {
			log?.close();
			await lock.release();
			throw error;
		}
	}

	private stopping: Promise<void> | undefined;

	private constructor(
		readonly paths: IEnginePaths,
		private readonly lock: EngineLock,
		private readonly engineLog: EngineLog,
	) { }

	get log(): IEngineLog {
		return this.engineLog;
	}

	stop(reason: string): Promise<void> {
		this.stopping ??= this.doStop(reason);
		return this.stopping;
	}

	private async doStop(reason: string): Promise<void> {
		this.engineLog.info(`engine stopping: ${reason}`);
		fs.rmSync(this.paths.infoFile, { force: true });
		this.engineLog.info('engine stopped');
		this.engineLog.close();
		await this.lock.release(); // last, so a new engine never shares files with this one
	}
}

/**
 * Reads who runs the engine. `undefined` when the file is missing or damaged.
 */
export function readEngineInfo(infoFile: string): IEngineInfo | undefined {
	try {
		const info = JSON.parse(fs.readFileSync(infoFile, 'utf8')) as Partial<IEngineInfo> | null;
		if (typeof info?.pid === 'number' && typeof info.startedAt === 'string') {
			return { pid: info.pid, startedAt: info.startedAt };
		}
	} catch {
		// treated as missing
	}
	return undefined;
}

function writeEngineInfo(infoFile: string, info: IEngineInfo): void {
	const temporary = `${infoFile}.tmp`;
	fs.writeFileSync(temporary, JSON.stringify(info), { mode: 0o600 });
	fs.renameSync(temporary, infoFile); // a reader never sees half a file
}

function createPrivateFolder(folder: string): void {
	fs.mkdirSync(dirname(folder), { recursive: true });
	try {
		fs.mkdirSync(folder, { mode: 0o700 });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || !fs.statSync(folder).isDirectory()) {
			throw error;
		}
	}
}

function isOpenToOthers(folder: string): boolean {
	return process.platform !== 'win32' && (fs.statSync(folder).mode & 0o077) !== 0;
}
