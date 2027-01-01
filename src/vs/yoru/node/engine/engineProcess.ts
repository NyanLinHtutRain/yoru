/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from 'fs';
import { DisposableStore } from '../../../base/common/lifecycle.js';
import { dirname } from '../../../base/common/path.js';
import { IAgentAdapter } from './engineAdapter.js';
import { AgentRunner } from './engineAgentRunner.js';
import { AuditLog } from './engineAudit.js';
import { EngineDatabase } from './engineDatabase.js';
import { EngineEvents } from './engineEvents.js';
import { EngineLock } from './engineLock.js';
import { EngineLog, IEngineLog } from './engineLog.js';
import { getEnginePaths, IEnginePaths } from './enginePaths.js';
import { PolicyGate } from './enginePolicyGate.js';
import { Scheduler } from './engineScheduler.js';
import { EngineServer } from './engineServer.js';
import { openEngineStore } from './engineStore.js';
import { EngineTasks } from './engineTasks.js';
import { WorktreePool } from './engineWorktrees.js';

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
	 * @param adapters The agents that can do tasks.
	 * @throws {EngineAlreadyRunningError} when another engine uses this data folder.
	 */
	static async start(dataDir: string, adapters: readonly IAgentAdapter[] = []): Promise<EngineProcess> {
		const paths = getEnginePaths(dataDir);
		await createPrivateFolder(dataDir);

		const lock = await EngineLock.tryAcquire(paths.lockFile);
		if (!lock) {
			throw new EngineAlreadyRunningError(dataDir, (await readEngineInfo(paths.infoFile))?.pid);
		}

		// Only the owner of the lock may touch the other files.
		const pid = process.pid;
		const startedAt = new Date().toISOString();
		let log: EngineLog | undefined;
		let store: EngineDatabase | undefined;
		let server: EngineServer | undefined;
		const disposables = new DisposableStore();
		const events = disposables.add(new EngineEvents());
		try {
			log = await EngineLog.open(paths.logFile);
			const previous = await readEngineInfo(paths.infoFile);
			if (previous) {
				log.warn(`the previous engine (pid ${previous.pid}, started ${previous.startedAt}) did not stop cleanly`);
			}
			store = await openEngineStore(paths.databaseFile, log);
			events.append('engine.started', { pid });
			const audit = new AuditLog(store);
			const tasks = disposables.add(new EngineTasks(store, events));
			const scheduler = disposables.add(new Scheduler({
				tasks,
				worktrees: new WorktreePool(paths.worktreesDir, store, log),
				runner: new AgentRunner(paths.runsDir, new PolicyGate(paths, audit, log), audit, log),
				log,
			}, adapters));
			server = await EngineServer.listen(paths.socketFile, { pid, startedAt, events, tasks: scheduler, log });
			await writeEngineInfo(paths.infoFile, { pid, startedAt });
			log.info(`engine started (pid ${pid}, node ${process.versions.node}, data ${dataDir})`);
			if (await isOpenToOthers(dataDir)) {
				log.warn(`other users of this computer can open ${dataDir}; run "chmod 700" on it`);
			}
			await log.flush();
			scheduler.start(); // last: nothing may fail once an agent works
			return new EngineProcess(paths, lock, log, store, events, server, scheduler, disposables);
		} catch (error) {
			log?.error('the engine could not start', error);
			await server?.close();
			disposables.dispose();
			await store?.close();
			await log?.close();
			await lock.release();
			throw error;
		}
	}

	private stopping: Promise<void> | undefined;

	private constructor(
		readonly paths: IEnginePaths,
		private readonly lock: EngineLock,
		private readonly engineLog: EngineLog,
		private readonly store: EngineDatabase,
		private readonly events: EngineEvents,
		private readonly server: EngineServer,
		private readonly scheduler: Scheduler,
		private readonly disposables: DisposableStore,
	) { }

	get log(): IEngineLog {
		return this.engineLog;
	}

	/** Records an error that ends the process. Resolves when it is in the log file. */
	logCrash(error: unknown): Promise<void> {
		this.engineLog.error('the engine crashed', error);
		return this.engineLog.flush();
	}

	stop(reason: string): Promise<void> {
		this.stopping ??= this.doStop(reason);
		return this.stopping;
	}

	private async doStop(reason: string): Promise<void> {
		this.engineLog.info(`engine stopping: ${reason}`);
		this.events.append('engine.stopping', { reason });
		await this.scheduler.shutdown(); // before the server, so that clients hear how it ended
		await this.server.close();
		this.disposables.dispose();
		await this.store.close();
		await fs.promises.rm(this.paths.infoFile, { force: true });
		this.engineLog.info('engine stopped');
		await this.engineLog.close();
		await this.lock.release(); // last, so a new engine never shares files with this one
	}
}

/**
 * Reads who runs the engine. `undefined` when the file is missing or damaged.
 */
export async function readEngineInfo(infoFile: string): Promise<IEngineInfo | undefined> {
	try {
		const info = JSON.parse(await fs.promises.readFile(infoFile, 'utf8')) as Partial<IEngineInfo> | null;
		if (typeof info?.pid === 'number' && typeof info.startedAt === 'string') {
			return { pid: info.pid, startedAt: info.startedAt };
		}
	} catch {
		// treated as missing
	}
	return undefined;
}

async function writeEngineInfo(infoFile: string, info: IEngineInfo): Promise<void> {
	const temporary = `${infoFile}.tmp`;
	await fs.promises.writeFile(temporary, JSON.stringify(info), { mode: 0o600 });
	await fs.promises.rename(temporary, infoFile); // a reader never sees half a file
}

async function createPrivateFolder(folder: string): Promise<void> {
	await fs.promises.mkdir(dirname(folder), { recursive: true });
	try {
		await fs.promises.mkdir(folder, { mode: 0o700 });
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || !(await fs.promises.stat(folder)).isDirectory()) {
			throw error;
		}
	}
}

async function isOpenToOthers(folder: string): Promise<boolean> {
	return process.platform !== 'win32' && ((await fs.promises.stat(folder)).mode & 0o077) !== 0;
}
