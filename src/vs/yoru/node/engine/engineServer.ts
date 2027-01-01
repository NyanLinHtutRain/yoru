/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { createServer, Server, Socket } from 'net';
import * as fs from 'fs';
import { Event } from '../../../base/common/event.js';
import { IJsonRpcRequest, JsonRpcError } from '../../../base/common/jsonRpcProtocol.js';
import { Disposable } from '../../../base/common/lifecycle.js';
import { ENGINE_EVENT_NOTIFICATION, ENGINE_PROTOCOL_VERSION, EngineErrorCode, IEngineHelloResult, IEventCursor } from '../../common/engine/engineProtocol.js';
import { EngineConnection } from './engineConnection.js';
import { EngineEvents } from './engineEvents.js';
import { IEngineLog } from './engineLog.js';
import { handleTaskRequest, ITaskRequests } from './engineTaskRequests.js';

/** The system's limit, with room for the final zero byte: 104 bytes on macOS, 108 on Linux. */
const MAX_SOCKET_PATH_BYTES = 103;

/** How long a client gets to read the last messages when the engine stops. */
const END_TIMEOUT = 1_000;

export interface IEngineServerContext {
	readonly pid: number;
	readonly startedAt: string;
	readonly events: EngineEvents;
	readonly tasks: ITaskRequests;
	readonly log: IEngineLog;
}

/**
 * Listens on the engine's socket. Only this user can connect to it.
 */
export class EngineServer {

	/**
	 * The caller must hold the engine's lock: a socket file that is already there is a leftover and is
	 * replaced.
	 */
	static async listen(socketFile: string, context: IEngineServerContext): Promise<EngineServer> {
		if (Buffer.byteLength(socketFile) > MAX_SOCKET_PATH_BYTES) {
			throw new Error(`the path of the data folder is too long: ${socketFile} must have at most ${MAX_SOCKET_PATH_BYTES} bytes`);
		}
		await fs.promises.rm(socketFile, { force: true });

		const result = new EngineServer(context);
		await new Promise<void>((resolve, reject) => {
			result.server.once('error', reject);
			result.server.once('listening', () => {
				result.server.off('error', reject);
				resolve();
			});
			// `listen` creates the file before it returns, so no moment exists in which others could connect.
			const umask = process.umask(0o177);
			try {
				result.server.listen(socketFile);
			} finally {
				process.umask(umask);
			}
		});
		result.server.on('error', error => context.log.error('the server had a problem', error));
		return result;
	}

	private readonly server: Server;
	private readonly sessions = new Set<EngineSession>();

	private constructor(private readonly context: IEngineServerContext) {
		this.server = createServer(socket => this.accept(socket));
	}

	/** Lets connected clients read what was already sent to them, then closes everything. */
	async close(): Promise<void> {
		const closed = new Promise<void>(resolve => this.server.close(() => resolve())); // also removes the socket file
		await Promise.all([...this.sessions].map(session => session.connection.end(END_TIMEOUT)));
		await closed;
	}

	private accept(socket: Socket): void {
		const session = new EngineSession(socket, this.context);
		this.sessions.add(session);
		Event.once(session.connection.onDidClose)(() => {
			this.sessions.delete(session);
			session.dispose();
		});
	}
}

/**
 * One connected client.
 */
class EngineSession extends Disposable {

	readonly connection: EngineConnection;

	private client: string | undefined;
	/** The last event sent, once the client has subscribed. */
	private sentSeq: number | undefined;

	constructor(socket: Socket, private readonly context: IEngineServerContext) {
		super();
		this.connection = this._register(new EngineConnection(
			socket,
			{ handleRequest: request => this.handleRequest(request) },
			(message, error) => context.log.error(message, error),
		));
		this._register(context.events.onDidAppend(() => this.sendEvents()));
		this._register(this.connection.onDidDrain(() => this.sendEvents()));
	}

	private handleRequest(request: IJsonRpcRequest): unknown {
		if (request.method === 'engine.hello') {
			return this.hello(request.params);
		}
		if (this.client === undefined) {
			throw new JsonRpcError(EngineErrorCode.HelloExpected, 'The first request must be engine.hello.');
		}
		const params = asRecord(request.params);
		switch (request.method) {
			case 'events.subscribe': return this.subscribe(params);
			case 'tasks.add':
			case 'tasks.list':
			case 'tasks.stop':
			case 'tasks.pause':
			case 'tasks.resume':
			case 'tasks.retry': return handleTaskRequest(this.context.tasks, request.method, params);
			default: throw new JsonRpcError(EngineErrorCode.MethodNotFound, `The engine has no method ${request.method}.`);
		}
	}

	private hello(params: unknown): IEngineHelloResult {
		const { protocolVersion, client } = asRecord(params);
		if (typeof protocolVersion !== 'number' || typeof client !== 'string' || !client) {
			throw new JsonRpcError(EngineErrorCode.InvalidParams, 'engine.hello needs protocolVersion and client.');
		}
		if (protocolVersion !== ENGINE_PROTOCOL_VERSION) {
			this.context.log.warn(`refused ${JSON.stringify(client.slice(0, 100))}: it speaks protocol version ${protocolVersion}, this engine speaks ${ENGINE_PROTOCOL_VERSION}`);
			setImmediate(() => this.connection.end(END_TIMEOUT)); // after the answer
			throw new JsonRpcError(
				EngineErrorCode.ProtocolMismatch,
				`The running YORU engine speaks protocol version ${ENGINE_PROTOCOL_VERSION}, but ${client} speaks version ${protocolVersion}. Restart the engine so that both have the same version.`,
				{ protocolVersion: ENGINE_PROTOCOL_VERSION },
			);
		}
		this.client = client;
		return { protocolVersion: ENGINE_PROTOCOL_VERSION, pid: this.context.pid, startedAt: this.context.startedAt };
	}

	private subscribe({ after }: Record<string, unknown>): IEventCursor {
		if (after !== undefined && !isEventCursor(after)) {
			throw new JsonRpcError(EngineErrorCode.InvalidParams, 'after must have a streamId and a seq.');
		}
		const { events } = this.context;
		const cursor = after ?? events.cursor;
		if (!events.canReadAfter(cursor)) {
			throw new JsonRpcError(EngineErrorCode.EventsUnavailable, 'The events after that place are no longer available.');
		}
		this.sentSeq = undefined;
		setImmediate(() => { // the client gets the answer before the first event
			this.sentSeq = cursor.seq;
			this.sendEvents();
		});
		return cursor;
	}

	/** Sends events for as long as the client keeps up; `onDidDrain` continues from there. */
	private sendEvents(): void {
		const { events, log } = this.context;
		while (this.sentSeq !== undefined && this.connection.isOpen && !this.connection.isCongested) {
			const event = events.get(this.sentSeq + 1);
			if (event === undefined) {
				if (this.sentSeq < events.cursor.seq) {
					// Better no connection than one with a hole in it: the client can start over.
					log.warn(`disconnected ${JSON.stringify(this.client?.slice(0, 100))}: it read too slowly and missed events`);
					this.connection.abort();
				}
				return;
			}
			this.sentSeq++;
			this.connection.send(`{"jsonrpc":"2.0","method":"${ENGINE_EVENT_NOTIFICATION}","params":${event}}`);
		}
	}
}

function asRecord(params: unknown): Record<string, unknown> {
	return typeof params === 'object' && params !== null ? params as Record<string, unknown> : {};
}

function isEventCursor(value: unknown): value is IEventCursor {
	const { streamId, seq } = asRecord(value);
	return typeof streamId === 'string' && Number.isSafeInteger(seq) && (seq as number) >= 0;
}
