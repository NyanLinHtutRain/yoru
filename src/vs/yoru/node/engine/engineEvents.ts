/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Emitter, Event } from '../../../base/common/event.js';
import { Disposable } from '../../../base/common/lifecycle.js';
import { generateUuid } from '../../../base/common/uuid.js';
import { EngineEventType, IEngineEventTypes, IEventCursor } from '../../common/engine/engineProtocol.js';

/**
 * The latest events of this engine, in order. Clients read from here at their own speed, so there is
 * one copy of each event however many clients there are and however slow they are.
 *
 * The oldest events are dropped once all of them together pass `maxBytes`.
 */
export class EngineEvents extends Disposable {

	private readonly _onDidAppend = this._register(new Emitter<void>());
	readonly onDidAppend: Event<void> = this._onDidAppend.event;

	private readonly streamId = generateUuid();
	/** seq to the event as JSON; it is sent as it is to every client. */
	private readonly events = new Map<number, string>();
	private bytes = 0;
	private oldest = 1;
	private latest = 0;

	constructor(private readonly maxBytes = 32 * 1024 * 1024) {
		super();
	}

	/** The place after the newest event. */
	get cursor(): IEventCursor {
		return { streamId: this.streamId, seq: this.latest };
	}

	append<T extends EngineEventType>(type: T, payload: IEngineEventTypes[T]): void {
		const json = JSON.stringify({ seq: this.latest + 1, ts: new Date().toISOString(), type, payload });
		this.latest++;
		this.events.set(this.latest, json);
		this.bytes += json.length;
		while (this.bytes > this.maxBytes && this.oldest < this.latest) {
			this.bytes -= this.events.get(this.oldest)!.length;
			this.events.delete(this.oldest++);
		}
		this._onDidAppend.fire();
	}

	/** Whether every event after this place is still here. */
	canReadAfter(cursor: IEventCursor): boolean {
		return cursor.streamId === this.streamId && cursor.seq >= this.oldest - 1 && cursor.seq <= this.latest;
	}

	/** One event as JSON, or `undefined` when it was dropped or has not happened yet. */
	get(seq: number): string | undefined {
		return this.events.get(seq);
	}
}
