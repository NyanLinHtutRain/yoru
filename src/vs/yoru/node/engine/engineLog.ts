/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from 'fs';
import { basename, dirname, extname, join } from '../../../base/common/path.js';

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
 * Lines are written synchronously so the last ones before a crash are not lost. This log is for the
 * engine's own few messages; the events of agent runs do not go through it.
 */
export class EngineLog implements IEngineLog {

	private readonly maxFileSize: number;
	private readonly maxFiles: number;
	private fd: number | undefined;
	private size = 0;

	constructor(private readonly file: string, options: IEngineLogOptions = {}) {
		this.maxFileSize = options.maxFileSize ?? 5 * 1024 * 1024;
		this.maxFiles = options.maxFiles ?? 5;
		fs.mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
		this.open();
	}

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

	close(): void {
		if (this.fd !== undefined) {
			fs.closeSync(this.fd);
			this.fd = undefined;
		}
	}

	private write(level: string, message: string): void {
		if (this.fd === undefined) {
			return;
		}
		const line = Buffer.from(`${new Date().toISOString()} [${level}] ${message}\n`);
		try {
			if (this.size > 0 && this.size + line.length > this.maxFileSize) {
				this.rotate();
			}
			fs.writeSync(this.fd, line);
			this.size += line.length;
		} catch {
			// A full disk or a deleted folder must not take the engine down with it.
		}
	}

	private open(): void {
		this.fd = fs.openSync(this.file, 'a', 0o600);
		this.size = fs.fstatSync(this.fd).size;
	}

	private rotate(): void {
		this.close();
		try {
			for (let index = this.maxFiles - 1; index >= 1; index--) {
				const from = index === 1 ? this.file : this.numbered(index - 1);
				if (fs.existsSync(from)) {
					fs.renameSync(from, this.numbered(index)); // replaces the oldest file
				}
			}
		} finally {
			this.open(); // if a rename failed, keep logging to the same file
		}
	}

	private numbered(index: number): string {
		const extension = extname(this.file);
		return join(dirname(this.file), `${basename(this.file, extension)}.${index}${extension}`);
	}
}
