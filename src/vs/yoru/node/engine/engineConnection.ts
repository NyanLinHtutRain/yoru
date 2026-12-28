/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { Socket } from 'net';
import { DeferredPromise } from '../../../base/common/async.js';
import { Emitter, Event } from '../../../base/common/event.js';
import { IJsonRpcProtocolHandlers, isJsonRpcResponse, JsonRpcMessage, JsonRpcProtocol } from '../../../base/common/jsonRpcProtocol.js';
import { Disposable } from '../../../base/common/lifecycle.js';
import { EngineErrorCode } from '../../common/engine/engineProtocol.js';

/** Far above any real message. A peer that sends more without a line end is not speaking this protocol. */
export const MAX_MESSAGE_BYTES = 16 * 1024 * 1024;

const NEWLINE = 10;

/**
 * One end of a connection between the engine and a client: JSON-RPC messages, one per line.
 */
export class EngineConnection extends Disposable {

	private readonly _onDidClose = this._register(new Emitter<void>());
	/** The connection is gone, whichever side ended it. */
	readonly onDidClose: Event<void> = this._onDidClose.event;

	private readonly _onDidDrain = this._register(new Emitter<void>());
	/** The peer has read enough that {@link isCongested} is false again. */
	readonly onDidDrain: Event<void> = this._onDidDrain.event;

	readonly protocol: JsonRpcProtocol;

	private pending: Buffer[] = [];
	private pendingBytes = 0;
	private ending = false;
	/** Settled after the listeners of {@link onDidClose} ran. */
	private readonly closed = new DeferredPromise<void>();

	constructor(
		private readonly socket: Socket,
		handlers: IJsonRpcProtocolHandlers,
		private readonly onProblem: (message: string, error?: unknown) => void,
	) {
		super();
		this.protocol = this._register(new JsonRpcProtocol(message => this.send(toJson(message)), handlers));

		socket.on('data', chunk => this.onData(chunk));
		socket.on('drain', () => {
			socket.resume();
			this._onDidDrain.fire();
		});
		socket.on('error', () => { /* a peer that disappears is normal; 'close' always follows */ });
		socket.on('close', () => {
			this._onDidClose.fire();
			void this.closed.complete();
		});
	}

	/** Whether the peer reads slower than we write. Wait for {@link onDidDrain} before sending more. */
	get isCongested(): boolean {
		return this.socket.writableNeedDrain;
	}

	get isOpen(): boolean {
		return !this.ending && !this.socket.destroyed && this.socket.writable;
	}

	/** Sends one message that is JSON already. */
	send(json: string): void {
		if (this.isOpen && !this.socket.write(`${json}\n`)) {
			this.socket.pause(); // take no more requests from a peer that does not read the answers
		}
	}

	/** Sends what is still waiting, then closes. A peer that does not read is cut off after `timeout`. */
	async end(timeout: number): Promise<void> {
		this.ending = true;
		this.socket.resume(); // or we would never notice that the peer closed its side
		this.socket.end();
		const timer = setTimeout(() => this.socket.destroy(), timeout);
		await this.closed.p;
		clearTimeout(timer);
	}

	/** Closes at once. {@link onDidClose} follows. */
	abort(): void {
		this.socket.destroy();
	}

	override dispose(): void {
		this.socket.destroy();
		super.dispose();
	}

	private onData(chunk: Buffer): void {
		let start = 0;
		while (!this.ending && !this.socket.destroyed) {
			const end = chunk.indexOf(NEWLINE, start);
			const part = chunk.subarray(start, end === -1 ? undefined : end);
			this.pendingBytes += part.length;
			if (this.pendingBytes > MAX_MESSAGE_BYTES) {
				this.onProblem(`closed a connection that sent a message of more than ${MAX_MESSAGE_BYTES} bytes`);
				this.socket.destroy();
				return;
			}
			this.pending.push(part);
			if (end === -1) {
				return;
			}
			const line = Buffer.concat(this.pending).toString('utf8'); // whole lines only: a chunk can end inside a character
			this.pending = [];
			this.pendingBytes = 0;
			start = end + 1;
			if (line.trim()) {
				this.onLine(line);
			}
		}
	}

	private onLine(line: string): void {
		let message: unknown;
		try {
			message = JSON.parse(line);
		} catch {
			this.sendError(EngineErrorCode.ParseError, 'The message is not valid JSON.');
			return;
		}
		if (!isJsonRpcInput(message)) {
			this.sendError(EngineErrorCode.InvalidRequest, 'The message is not a JSON-RPC request, notification or response.');
			return;
		}
		this.protocol.handleMessage(message).catch(error => this.onProblem('could not handle a message', error));
	}

	/** An error that belongs to no request, because the request could not be read. */
	private sendError(code: EngineErrorCode, message: string): void {
		this.send(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code, message } }));
	}
}

/** JSON leaves out `undefined`, and an answer without a result would leave the caller waiting forever. */
function toJson(message: JsonRpcMessage): string {
	return JSON.stringify(message, isJsonRpcResponse(message) ? (key, value) => key === 'result' && value === undefined ? null : value : undefined);
}

/** `JsonRpcProtocol` expects well-formed messages and throws or stays silent on others. */
function isJsonRpcInput(value: unknown): value is JsonRpcMessage | JsonRpcMessage[] {
	if (Array.isArray(value)) {
		return value.length > 0 && value.every(isJsonRpcMessage);
	}
	return isJsonRpcMessage(value);
}

function isJsonRpcMessage(value: unknown): value is JsonRpcMessage {
	if (typeof value !== 'object' || value === null) {
		return false;
	}
	const { id, method, result, error } = value as { id?: unknown; method?: unknown; result?: unknown; error?: unknown };
	if (id !== undefined && id !== null && typeof id !== 'string' && typeof id !== 'number') {
		return false;
	}
	if (method !== undefined) {
		return typeof method === 'string' && id !== null;
	}
	return id !== undefined && (result !== undefined || (typeof error === 'object' && error !== null));
}
