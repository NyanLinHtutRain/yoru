/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from 'fs';
import { basename, dirname, extname, join } from '../../../base/common/path.js';
import { maskSecrets } from './engineSecrets.js';

export interface IEngineLog {
	info(message: string): void;
	warn(message: string): void;
	error(message: string, error?: unknown): void;
}

export interface IEngineLogOptions {
	/** A new file is started before the current one would grow past this many bytes. */
	readonly maxFileSize?: number;
	/** How many files to keep, the current one included. */
	readonly maxFiles?: number;
}

/**
 * The engine's own log: `engine.log`, then `engine.1.log` (newer) to `engine.N.log` (older).
 *
 * Lines are written in order in the background; {@link flush} and {@link close} wait for them. This
 * log is for the engine's own few messages; the events of agent runs do not go through it.
 */
export class EngineLog implements IEngineLog {

	static async open(file: string, options: IEngineLogOptions = {}): Promise<EngineLog> {
		const log = new EngineLog(file, options.maxFileSize ?? 5 * 1024 * 1024, options.maxFiles ?? 5);
		await log.openFile();
		return log;
	}

	private handle: fs.promises.FileHandle | undefined;
	private size = 0;
	private closed = false;
	private written: Promise<void> = Promise.resolve();

	private constructor(
		private readonly file: string,
		private readonly maxFileSize: number,
		private readonly maxFiles: number,
	) { }

	info(message: string): void {
		this.write('info', message);
	}

	warn(message: string): void {
		this.write('warning', message);
	}

	error(message: string, error?: unknown): void {
		const detail = error instanceof Error ? error.stack ?? error.message : error === undefined ? '' : String(error);
		this.write('error', detail ? `${message}: ${detail}` : message);
	}

	/** Resolves when every line so far is in the file. */
	flush(): Promise<void> {
		return this.written;
	}

	async close(): Promise<void> {
		this.closed = true;
		await this.written;
		await this.closeFile();
	}

	private write(level: string, message: string): void {
		if (!this.closed) {
			const line = Buffer.from(`${new Date().toISOString()} [${level}] ${maskSecrets(message)}\n`);
			this.written = this.written.then(() => this.append(line));
		}
	}

	private async append(line: Buffer): Promise<void> {
		try {
			if (this.size > 0 && this.size + line.length > this.maxFileSize) {
				await this.rotate();
			}
			const handle = this.handle ?? await this.openFile();
			await handle.appendFile(line);
			this.size += line.length;
		} catch {
			// A full disk or a deleted folder must not take the engine down with it.
		}
	}

	private async openFile(): Promise<fs.promises.FileHandle> {
		await fs.promises.mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
		this.handle = await fs.promises.open(this.file, 'a', 0o600);
		this.size = (await this.handle.stat()).size;
		return this.handle;
	}

	private async closeFile(): Promise<void> {
		const handle = this.handle;
		this.handle = undefined;
		await handle?.close();
	}

	private async rotate(): Promise<void> {
		await this.closeFile(); // the next line opens a new file, or this one again if a rename failed
		for (let index = this.maxFiles - 1; index >= 1; index--) {
			try {
				// replaces the oldest file
				await fs.promises.rename(index === 1 ? this.file : this.numbered(index - 1), this.numbered(index));
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
					throw error;
				}
			}
		}
	}

	private numbered(index: number): string {
		const extension = extname(this.file);
		return join(dirname(this.file), `${basename(this.file, extension)}.${index}${extension}`);
	}
}
