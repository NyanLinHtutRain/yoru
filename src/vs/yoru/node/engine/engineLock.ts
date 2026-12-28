/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { Database } from '@vscode/sqlite3';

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
		const database = await openDatabase(lockFile);
		try {
			await exec(database, 'BEGIN EXCLUSIVE');
			return new EngineLock(database);
		} catch (error) {
			await closeDatabase(database);
			if ((error as NodeJS.ErrnoException).code === 'SQLITE_BUSY') {
				return undefined;
			}
			throw error;
		}
	}

	private constructor(private readonly database: Database) { }

	async release(): Promise<void> {
		await closeDatabase(this.database);
	}
}

async function openDatabase(path: string): Promise<Database> {
	const sqlite3 = await import('@vscode/sqlite3');
	return new Promise((resolve, reject) => {
		const database = new sqlite3.default.Database(path, error => error ? reject(error) : resolve(database));
	});
}

function exec(database: Database, sql: string): Promise<void> {
	return new Promise((resolve, reject) => database.exec(sql, error => error ? reject(error) : resolve()));
}

function closeDatabase(database: Database): Promise<void> {
	return new Promise((resolve, reject) => database.close(error => error ? reject(error) : resolve()));
}
