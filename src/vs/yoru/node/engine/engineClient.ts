/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { connect, Socket } from 'net';
import { raceTimeout } from '../../../base/common/async.js';
import { Emitter, Event } from '../../../base/common/event.js';
import { JsonRpcError } from '../../../base/common/jsonRpcProtocol.js';
import { Disposable } from '../../../base/common/lifecycle.js';
import { ENGINE_EVENT_NOTIFICATION, ENGINE_PROTOCOL_VERSION, EngineErrorCode, EngineMethod, IEngineEvent, IEngineHelloResult, IEngineMethods, IEventCursor } from '../../common/engine/engineProtocol.js';
import { EngineConnection } from './engineConnection.js';

const HELLO_TIMEOUT = 5_000;

export class EngineNotRunningError extends Error {
	constructor() {
		super('The YORU engine is not running.');
	}
}

export class EngineConnectionClosedError extends Error {
	constructor() {
		super('The connection to the YORU engine was closed.');
	}
}

/**
 * A connection to a running engine. It does not reconnect: after {@link onDidClose}, connect again
 * and pass the last event you saw to {@link subscribe}.
 *
 * Errors from the engine are `JsonRpcError`s with an {@link EngineErrorCode}.
 */
export class EngineClient extends Disposable {

	/**
	 * @param name Who is calling, for the engine's log.
	 * @throws {EngineNotRunningError}
	 */
	static async connect(socketFile: string, name: string, protocolVersion = ENGINE_PROTOCOL_VERSION): Promise<EngineClient> {
		const client = new EngineClient(await openSocket(socketFile));
		try {
			const engine = await raceTimeout(client.request('engine.hello', { protocolVersion, client: name }), HELLO_TIMEOUT);
			if (!engine) {
				throw new Error(`The YORU engine did not answer within ${HELLO_TIMEOUT} ms.`);
			}
			client._engine = engine;
			return client;
		} catch (error) {
			client.dispose();
			throw error;
		}
	}

	private readonly _onDidReceiveEvent = this._register(new Emitter<IEngineEvent>());
	/** Listen before calling {@link subscribe}: events can arrive together with its answer. */
	readonly onDidReceiveEvent: Event<IEngineEvent> = this._onDidReceiveEvent.event;

	readonly onDidClose: Event<void>;

	private readonly connection: EngineConnection;
	private _engine: IEngineHelloResult | undefined;

	private constructor(socket: Socket) {
		super();
		this.connection = this._register(new EngineConnection(
			socket,
			{
				handleNotification: notification => {
					if (notification.method === ENGINE_EVENT_NOTIFICATION) {
						this._onDidReceiveEvent.fire(notification.params as IEngineEvent);
					}
				}
			},
			() => { /* the caller sees the connection close */ },
		));
		this.onDidClose = this.connection.onDidClose;
		this._register(this.connection.onDidClose(() => this.connection.protocol.cancelAllRequests()));
	}

	/** The engine at the other end. */
	get engine(): IEngineHelloResult {
		return this._engine!;
	}

	async request<M extends EngineMethod>(method: M, params: IEngineMethods[M]['params']): Promise<IEngineMethods[M]['result']> {
		if (!this.connection.isOpen) {
			throw new EngineConnectionClosedError();
		}
		try {
			return await this.connection.protocol.sendRequest<IEngineMethods[M]['result']>({ method, params });
		} catch (error) {
			// Without an answer from the engine, the only way a request ends is a lost connection.
			throw error instanceof JsonRpcError ? error : new EngineConnectionClosedError();
		}
	}

	/**
	 * Starts {@link onDidReceiveEvent}: everything after the given place, then new events. Without a
	 * place, only new events. Returns the place where the events start.
	 *
	 * @throws `JsonRpcError` with {@link EngineErrorCode.EventsUnavailable} when events after that place are gone.
	 */
	subscribe(after?: IEventCursor): Promise<IEventCursor> {
		return this.request('events.subscribe', { after });
	}
}

function openSocket(socketFile: string): Promise<Socket> {
	return new Promise((resolve, reject) => {
		const socket = connect(socketFile);
		const onError = (error: NodeJS.ErrnoException) => {
			// No file, or a file left behind by an engine that was killed.
			reject(error.code === 'ENOENT' || error.code === 'ECONNREFUSED' ? new EngineNotRunningError() : error);
		};
		socket.once('error', onError);
		socket.once('connect', () => {
			socket.off('error', onError);
			resolve(socket);
		});
	});
}
