/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { Database } from '@vscode/sqlite3';
import { AsyncLocalStorage } from 'async_hooks';
import { Sequencer } from '../../../base/common/async.js';

export type SqlValue = string | number | null;

export interface ISqlAccess {
	/** Runs any number of statements, without parameters. */
	exec(sql: string): Promise<void>;
	/** Runs one statement. `lastId` has a meaning only after an INSERT. */
	run(sql: string, ...params: SqlValue[]): Promise<{ readonly changes: number; readonly lastId: number }>;
	/** The first row, or `undefined` when there is none. */
	get<T>(sql: string, ...params: SqlValue[]): Promise<T | undefined>;
	all<T>(sql: string, ...params: SqlValue[]): Promise<T[]>;
}

/**
 * An SQLite database file, with promises.
 *
 * There is one connection, and SQLite's transactions belong to the connection, not to the caller. So
 * everything runs one after the other here: a statement from elsewhere waits until an open
 * transaction has ended, and cannot become part of it by accident.
 */
export class EngineDatabase implements ISqlAccess {

	static async open(file: string): Promise<EngineDatabase> {
		const sqlite3 = await import('@vscode/sqlite3');
		return new Promise((resolve, reject) => {
			const database = new sqlite3.default.Database(file, error => error ? reject(error) : resolve(new EngineDatabase(database)));
		});
	}

	private readonly connection: Connection;
	private readonly sequencer = new Sequencer();
	private readonly currentTransaction = new AsyncLocalStorage<Transaction>();

	private constructor(private readonly database: Database) {
		database.serialize(); // statements run in the order they were given
		this.connection = new Connection(database);
	}

	exec(sql: string): Promise<void> {
		return this.queue(() => this.connection.exec(sql));
	}

	run(sql: string, ...params: SqlValue[]): Promise<{ readonly changes: number; readonly lastId: number }> {
		return this.queue(() => this.connection.run(sql, ...params));
	}

	get<T>(sql: string, ...params: SqlValue[]): Promise<T | undefined> {
		return this.queue(() => this.connection.get<T>(sql, ...params));
	}

	all<T>(sql: string, ...params: SqlValue[]): Promise<T[]> {
		return this.queue(() => this.connection.all<T>(sql, ...params));
	}

	/**
	 * Everything `body` does through `transaction` is stored together, or not at all when it throws.
	 * Everyone else waits meanwhile, so do nothing slow in it, such as running a command.
	 */
	transaction<T>(body: (transaction: ISqlAccess) => Promise<T>): Promise<T> {
		return this.queue(async () => {
			await this.connection.exec('BEGIN IMMEDIATE');
			const transaction = new Transaction(this.connection);
			try {
				const result = await this.currentTransaction.run(transaction, () => body(transaction));
				transaction.ended = true;
				await this.connection.exec('COMMIT');
				return result;
			} catch (error) {
				transaction.ended = true;
				await this.rollback();
				throw error;
			}
		});
	}

	/** Waits for everything asked for before. */
	close(): Promise<void> {
		return this.queue(() => new Promise((resolve, reject) => this.database.close(error => error ? reject(error) : resolve())));
	}

	private async rollback(): Promise<void> {
		try {
			await this.connection.exec('ROLLBACK');
		} catch (error) {
			// After some errors, such as a full disk, SQLite has already done it.
			if (!(error as Error).message.includes('no transaction is active')) {
				throw error;
			}
		}
	}

	private async queue<T>(task: () => Promise<T>): Promise<T> {
		const transaction = this.currentTransaction.getStore();
		if (transaction && !transaction.ended) {
			// It would wait for the transaction, which waits for it.
			throw new Error('A transaction is open here: use it instead of the database.');
		}
		return this.sequencer.queue(task);
	}
}

class Connection implements ISqlAccess {

	constructor(private readonly database: Database) { }

	exec(sql: string): Promise<void> {
		return new Promise((resolve, reject) => this.database.exec(sql, error => error ? reject(error) : resolve()));
	}

	run(sql: string, ...params: SqlValue[]): Promise<{ readonly changes: number; readonly lastId: number }> {
		return new Promise((resolve, reject) => this.database.run(sql, params, function (error) {
			if (error) {
				reject(error);
			} else {
				resolve({ changes: this.changes, lastId: this.lastID });
			}
		}));
	}

	get<T>(sql: string, ...params: SqlValue[]): Promise<T | undefined> {
		return new Promise((resolve, reject) => this.database.get(sql, params, (error: Error | null, row: T | undefined) => error ? reject(error) : resolve(row)));
	}

	all<T>(sql: string, ...params: SqlValue[]): Promise<T[]> {
		return new Promise((resolve, reject) => this.database.all(sql, params, (error: Error | null, rows: T[]) => error ? reject(error) : resolve(rows)));
	}
}

class Transaction implements ISqlAccess {

	ended = false;

	constructor(private readonly connection: Connection) { }

	async exec(sql: string): Promise<void> {
		return this.whileOpen().exec(sql);
	}

	async run(sql: string, ...params: SqlValue[]): Promise<{ readonly changes: number; readonly lastId: number }> {
		return this.whileOpen().run(sql, ...params);
	}

	async get<T>(sql: string, ...params: SqlValue[]): Promise<T | undefined> {
		return this.whileOpen().get<T>(sql, ...params);
	}

	async all<T>(sql: string, ...params: SqlValue[]): Promise<T[]> {
		return this.whileOpen().all<T>(sql, ...params);
	}

	private whileOpen(): Connection {
		if (this.ended) {
			throw new Error('This transaction has already ended.');
		}
		return this.connection;
	}
}
