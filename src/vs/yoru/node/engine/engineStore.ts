/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from 'fs';
import { EngineDatabase } from './engineDatabase.js';
import { IEngineLog } from './engineLog.js';
import { ENGINE_SCHEMA } from './engineSchema.js';

export class EngineStoreTooNewError extends Error {
	constructor(readonly file: string, version: number, supported: number) {
		super(`The engine database ${file} was made by a newer YORU (version ${version}; this YORU knows versions up to ${supported}). It was not changed. Update YORU to use it.`);
	}
}

/**
 * Opens the engine's database, and creates or upgrades it first when needed. An upgrade happens
 * completely or not at all, and the database as it was is kept next to it.
 *
 * Only for the owner of the engine lock: two engines must not upgrade the same file.
 *
 * @throws {EngineStoreTooNewError} when a newer engine has upgraded it.
 */
export async function openEngineStore(file: string, log: IEngineLog, schema: readonly string[] = ENGINE_SCHEMA): Promise<EngineDatabase> {
	let database: EngineDatabase | undefined;
	try {
		await (await fs.promises.open(file, 'a', 0o600)).close(); // SQLite would let everyone read a new file
		database = await EngineDatabase.open(file);

		// First, because everything after this may write to the file.
		const version = (await database.get<{ user_version: number }>('PRAGMA user_version'))!.user_version;
		if (version > schema.length) {
			throw new EngineStoreTooNewError(file, version, schema.length);
		}

		// FULL: what was committed is still there after a power cut. A forgotten merge could be repeated.
		await database.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = OFF;');
		if (version < schema.length) {
			const backup = version > 0 ? await backUp(database, file, version) : undefined;
			await upgrade(database, schema, version);
			log.info(backup
				? `engine database upgraded from version ${version} to ${schema.length}; the old one is ${backup}`
				: `engine database created (version ${schema.length})`);
		}
		await database.exec('PRAGMA foreign_keys = ON');
		return database;
	} catch (error) {
		await database?.close();
		if (error instanceof EngineStoreTooNewError) {
			throw error;
		}
		throw new Error(`Cannot open the engine database ${file}: ${(error as Error).message}`, { cause: error });
	}
}

/**
 * `foreign_keys` must be off: a step that replaces a table drops the old one, which other tables
 * still point to. SQLite ignores that setting inside a transaction, so the references are checked here.
 */
async function upgrade(database: EngineDatabase, schema: readonly string[], from: number): Promise<void> {
	await database.transaction(async transaction => {
		for (const step of schema.slice(from)) {
			await transaction.exec(step);
		}
		const broken = await transaction.all<{ table: string; parent: string }>('PRAGMA foreign_key_check');
		if (broken.length) {
			throw new Error(`the upgrade from version ${from} to ${schema.length} left ${broken.length} broken references, the first from ${broken[0].table} to ${broken[0].parent}`);
		}
		await transaction.exec(`PRAGMA user_version = ${schema.length}`);
	});
}

/**
 * One backup per version, so that an upgrade that keeps failing does not fill the disk. Not a copy of
 * the file, because the latest changes can still be in the `-wal` file next to it.
 */
async function backUp(database: EngineDatabase, file: string, version: number): Promise<string> {
	const backup = `${file}.v${version}.backup`;
	const temporary = `${backup}.tmp`;
	await fs.promises.rm(temporary, { force: true });
	const handle = await fs.promises.open(temporary, 'wx', 0o600); // SQLite accepts a file that is empty
	try {
		await database.run('VACUUM INTO ?', temporary);
		await handle.sync(); // SQLite does not do it for this file
	} finally {
		await handle.close();
	}
	await fs.promises.rename(temporary, backup);
	return backup;
}
