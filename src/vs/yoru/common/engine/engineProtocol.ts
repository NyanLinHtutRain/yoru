/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * What the engine and its clients (the app, the `yoru` commands) say to each other: JSON-RPC 2.0,
 * one JSON message per line, over a Unix socket.
 *
 * The first request on a connection is `engine.hello`. Increase the version with every change that an
 * older client or engine would misunderstand; both sides must have the same one.
 */
export const ENGINE_PROTOCOL_VERSION = 1;

/** Every request a client can send. */
export interface IEngineMethods {
	'engine.hello': { params: IEngineHelloParams; result: IEngineHelloResult };
	'events.subscribe': { params: IEventsSubscribeParams; result: IEventCursor };
}

export type EngineMethod = keyof IEngineMethods;

export interface IEngineHelloParams {
	readonly protocolVersion: number;
	/** Who is calling, for the engine's log. */
	readonly client: string;
}

export interface IEngineHelloResult {
	readonly protocolVersion: number;
	readonly pid: number;
	/** ISO 8601 */
	readonly startedAt: string;
}

/**
 * A place in the event stream: "I have seen everything up to and including `seq`".
 */
export interface IEventCursor {
	/** Changes when the sequence numbers start again, so an old cursor is never mistaken for a new one. */
	readonly streamId: string;
	/** 0 is the place before the first event. */
	readonly seq: number;
}

export interface IEventsSubscribeParams {
	/**
	 * Send everything after this place, then new events as they happen. Without it, only new events.
	 * Fails with {@link EngineErrorCode.EventsUnavailable} when that would leave a gap.
	 */
	readonly after?: IEventCursor;
}

/** The payload of each type of event. */
export interface IEngineEventTypes {
	'engine.started': { readonly pid: number };
	'engine.stopping': { readonly reason: string };
}

export type EngineEventType = keyof IEngineEventTypes;

export type IEngineEvent = {
	[T in EngineEventType]: {
		/** 1, 2, 3, ... without gaps, across everything the engine does. */
		readonly seq: number;
		/** ISO 8601 */
		readonly ts: string;
		readonly type: T;
		readonly payload: IEngineEventTypes[T];
	}
}[EngineEventType];

/** The notification that carries one {@link IEngineEvent}. */
export const ENGINE_EVENT_NOTIFICATION = 'event';

export const enum EngineErrorCode {
	// from the JSON-RPC 2.0 specification
	ParseError = -32700,
	InvalidRequest = -32600,
	MethodNotFound = -32601,
	InvalidParams = -32602,

	/** The first request was not `engine.hello`. */
	HelloExpected = 1,
	/** Client and engine have different protocol versions. */
	ProtocolMismatch = 2,
	/** The events after the given place are gone. Read the current state again and subscribe without `after`. */
	EventsUnavailable = 3,
}
