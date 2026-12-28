/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { EngineDatabase } from './engineDatabase.js';

/**
 * Makes sure only one engine uses a data folder.
 *
 * The lock is an exclusive SQLite transaction on an otherwise empty file, so the operating system
 * holds it and drops it when the process ends, however it ends. A pid file cannot promise that: after
 * a crash its pid may belong to another program, and two engines starting together could both decide
 * that the old file is stale.
 */
export class EngineLock {

	/**
	 * Takes the lock, or returns `undefined` when another engine holds it.
	 */
	static async tryAcquire(lockFile: string): Promise<EngineLock | undefined> {
		const database = await EngineDatabase.open(lockFile);
		try {
			await database.exec('BEGIN EXCLUSIVE');
			return new EngineLock(database);
		} catch (error) {
			await database.close();
			if ((error as NodeJS.ErrnoException).code === 'SQLITE_BUSY') {
				return undefined;
			}
			throw error;
		}
	}

	private constructor(private readonly database: EngineDatabase) { }

	async release(): Promise<void> {
		await this.database.close();
	}
}
