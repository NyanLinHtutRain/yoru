/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import assert from 'assert';
import * as fs from 'fs';
import { connect, createServer, Socket } from 'net';
import * as os from 'os';
import { DeferredPromise } from '../../../../base/common/async.js';
import { Event } from '../../../../base/common/event.js';
import { JsonRpcError } from '../../../../base/common/jsonRpcProtocol.js';
import { join } from '../../../../base/common/path.js';
import { ensureNoDisposablesAreLeakedInTestSuite } from '../../../../base/test/common/utils.js';
import { ENGINE_PROTOCOL_VERSION, EngineErrorCode, IEngineEvent } from '../../../common/engine/engineProtocol.js';
import { EngineClient, EngineConnectionClosedError, EngineNotRunningError } from '../../../node/engine/engineClient.js';
import { EngineConnection, MAX_MESSAGE_BYTES } from '../../../node/engine/engineConnection.js';
import { EngineEvents } from '../../../node/engine/engineEvents.js';
import { EngineServer } from '../../../node/engine/engineServer.js';
import { ITaskRequests } from '../../../node/engine/engineTaskRequests.js';

/** A client that is written by hand, to do what `EngineClient` never would. */
class RawClient {
	private readonly messages: unknown[] = [];
	private readonly waiting: ((message: unknown) => void)[] = [];
	private text = '';
	readonly closed: Promise<void>;

	static async connect(socketFile: string): Promise<RawClient> {
		const socket = connect(socketFile);
		await new Promise<void>((resolve, reject) => socket.once('connect', resolve).once('error', reject));
		return new RawClient(socket);
	}

	private constructor(readonly socket: Socket) {
		this.closed = new Promise(resolve => socket.once('close', () => resolve()));
		socket.on('error', () => { });
		socket.setEncoding('utf8').on('data', chunk => {
			const lines = (this.text + chunk).split('\n');
			this.text = lines.pop()!;
			for (const line of lines) {
				const message = JSON.parse(line);
				const next = this.waiting.shift();
				if (next) {
					next(message);
				} else {
					this.messages.push(message);
				}
			}
		});
	}

	next<T>(): Promise<T> {
		return this.messages.length ? Promise.resolve(this.messages.shift() as T) : new Promise(resolve => this.waiting.push(message => resolve(message as T)));
	}

	request<T>(method: string, params?: unknown): Promise<T> {
		this.socket.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) + '\n');
		return this.next<T>();
	}

	hello(): Promise<unknown> {
		return this.request('engine.hello', { protocolVersion: ENGINE_PROTOCOL_VERSION, client: 'raw' });
	}
}

const noTasks = () => Promise.reject(new Error('These tests have no tasks.'));
const NO_TASKS: ITaskRequests = { add: noTasks, list: noTasks, stop: noTasks, pause: noTasks, resume: noTasks, retry: noTasks };

interface IErrorAnswer { id: unknown; error: { code: number; message: string } }
interface IEventMessage { method: string; params: IEngineEvent }

suite('YORU engine server', function () {
	this.timeout(20_000);

	let folder: string;
	let socketFile: string;
	let events: EngineEvents;
	let server: EngineServer | undefined;
	let logged: string[];
	let rawClients: RawClient[];

	// Before the check for leaks, which must find every connection closed.
	teardown(async () => {
		rawClients.forEach(client => client.socket.destroy());
		await server?.close();
		server = undefined;
		fs.rmSync(folder, { recursive: true, force: true });
	});

	const store = ensureNoDisposablesAreLeakedInTestSuite();

	setup(() => {
		folder = fs.mkdtempSync(join(os.tmpdir(), 'yoru-rpc-'));
		socketFile = join(folder, 'engine.sock');
		logged = [];
		rawClients = [];
	});

	async function listen(maxBytes?: number): Promise<void> {
		events = store.add(new EngineEvents(maxBytes));
		const log = (message: string) => { logged.push(message); };
		server = await EngineServer.listen(socketFile, { pid: 42, startedAt: '2026-01-01T00:00:00.000Z', events, tasks: NO_TASKS, log: { info: log, warn: log, error: log } });
	}

	async function client(): Promise<EngineClient> {
		return store.add(await EngineClient.connect(socketFile, 'test'));
	}

	async function rawClient(): Promise<RawClient> {
		const raw = await RawClient.connect(socketFile);
		rawClients.push(raw);
		return raw;
	}

	/** Collects events until `count` have arrived. */
	function collect(from: EngineClient, count: number): Promise<IEngineEvent[]> {
		const all: IEngineEvent[] = [];
		const done = new DeferredPromise<IEngineEvent[]>();
		store.add(from.onDidReceiveEvent(event => {
			all.push(event);
			if (all.length === count) {
				void done.complete(all);
			}
		}));
		return done.p;
	}

	function append(count: number, size = 1): void {
		for (let i = 0; i < count; i++) {
			events.append('engine.stopping', { reason: 'x'.repeat(size) });
		}
	}

	function numbers(from: number, to: number): number[] {
		return Array.from({ length: to - from + 1 }, (_, index) => from + index);
	}

	function hasCode(code: EngineErrorCode): (error: unknown) => boolean {
		return error => error instanceof JsonRpcError && error.code === code;
	}

	test('answers hello with the engine it belongs to', async () => {
		await listen();
		assert.deepStrictEqual((await client()).engine, { protocolVersion: ENGINE_PROTOCOL_VERSION, pid: 42, startedAt: '2026-01-01T00:00:00.000Z' });
	});

	test('only this user can open the socket, and the umask is left alone', async () => {
		const umask = process.umask();
		await listen();
		assert.strictEqual(fs.statSync(socketFile).mode & 0o777, 0o600);
		assert.strictEqual(process.umask(), umask);
	});

	test('says so when no engine runs, with and without a leftover file', async () => {
		await assert.rejects(EngineClient.connect(socketFile, 'test'), EngineNotRunningError);
		await listen();
		fs.linkSync(socketFile, `${socketFile}.kept`); // closing removes only the original name
		await server!.close();
		server = undefined;
		fs.renameSync(`${socketFile}.kept`, socketFile);
		await assert.rejects(EngineClient.connect(socketFile, 'test'), EngineNotRunningError);

		await listen(); // replaces the leftover
		await client();
	});

	test('refuses a path that is too long for a socket', async () => {
		socketFile = join(folder, 'x'.repeat(100), 'engine.sock');
		await assert.rejects(listen(), /path of the data folder is too long/);
	});

	test('reports errors by code and stays usable', async () => {
		await listen();
		const raw = await rawClient();
		const early = await raw.request<IErrorAnswer>('events.subscribe', {});
		const badHello = await raw.request<IErrorAnswer>('engine.hello', { client: 'raw' });
		await raw.hello();
		const unknown = await raw.request<IErrorAnswer>('no.such.method');
		const badCursor = await raw.request<IErrorAnswer>('events.subscribe', { after: { streamId: 'a', seq: -1 } });
		assert.deepStrictEqual(
			[early, badHello, unknown, badCursor].map(answer => answer.error.code),
			[EngineErrorCode.HelloExpected, EngineErrorCode.InvalidParams, EngineErrorCode.MethodNotFound, EngineErrorCode.InvalidParams],
		);
	});

	test('survives input that is not JSON-RPC', async () => {
		await listen();
		const raw = await rawClient();
		const codes: number[] = [];
		for (const line of ['{', 'null', '1', '"a"', '[]', '[1]', '{}', '{"id":{},"method":"a"}', '{"id":1,"method":5}', '{"id":1,"error":null}']) {
			raw.socket.write(line + '\n');
			codes.push((await raw.next<IErrorAnswer>()).error.code);
		}
		assert.deepStrictEqual(codes, [EngineErrorCode.ParseError, ...Array(9).fill(EngineErrorCode.InvalidRequest)]);

		raw.socket.write('\n{"jsonrpc":"2.0","method":"unknown.notification"}\n{"jsonrpc":"2.0","id":9,"result":1}\n'); // valid, and ignored
		assert.strictEqual((await raw.hello() as { id: number }).id, 1);
	});

	test('refuses another protocol version with a message that says what to do, then disconnects', async () => {
		await listen();
		await assert.rejects(EngineClient.connect(socketFile, 'new app', 999), error => {
			assert.ok(hasCode(EngineErrorCode.ProtocolMismatch)(error));
			assert.match((error as Error).message, /speaks protocol version 1, but new app speaks version 999\. Restart the engine/);
			return true;
		});

		const raw = await rawClient();
		// one byte at a time: a character can be split between two chunks
		const bytes = Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'engine.hello', params: { protocolVersion: 999, client: 'ヨル' } }) + '\n');
		raw.socket.setNoDelay(true);
		for (const byte of bytes) {
			await new Promise<void>(resolve => raw.socket.write(Buffer.of(byte), () => setImmediate(resolve)));
		}
		assert.match((await raw.next<IErrorAnswer>()).error.message, /but ヨル speaks/);
		await raw.closed;
	});

	test('disconnects a client that sends an endless message', async () => {
		await listen();
		const raw = await rawClient();
		raw.socket.write(Buffer.alloc(MAX_MESSAGE_BYTES + 1, 'x'));
		await raw.closed;
		assert.match(logged.join(), /closed a connection that sent a message of more than/);
		await client();
	});

	test('sends every client all events, in order', async () => {
		await listen();
		append(2);
		const [one, two] = [await client(), await client()];
		const received = [collect(one, 50), collect(two, 50)];
		assert.deepStrictEqual(await Promise.all([one.subscribe(), two.subscribe()]), [events.cursor, events.cursor]);
		append(50);
		for (const list of await Promise.all(received)) {
			assert.deepStrictEqual(list.map(event => event.seq), numbers(3, 52));
		}
	});

	test('a client that reconnects gets exactly what it missed', async () => {
		await listen();
		const first = await client();
		const before = collect(first, 3);
		const { streamId } = await first.subscribe();
		append(3);
		const seen = (await before).at(-1)!.seq;
		first.dispose();
		append(4);

		const second = await client();
		const after = collect(second, 6);
		await second.subscribe({ streamId, seq: seen });
		append(2);
		assert.deepStrictEqual((await after).map(event => event.seq), numbers(4, 9));
	});

	test('answers a subscription before it sends the missed events', async () => {
		await listen();
		const start = events.cursor;
		append(2);
		const raw = await rawClient();
		await raw.hello();
		const messages = [await raw.request<Partial<IEventMessage>>('events.subscribe', { after: start }), await raw.next<IEventMessage>(), await raw.next<IEventMessage>()];
		assert.deepStrictEqual(messages.map(message => message.params?.seq ?? 'answer'), ['answer', 1, 2]);
	});

	test('says when the missed events are gone instead of leaving a gap', async () => {
		await listen(1_000);
		const { streamId } = events.cursor;
		append(10, 200);
		const one = await client();
		for (const after of [{ streamId, seq: 1 }, { streamId, seq: 11 }, { streamId: 'an earlier engine', seq: 9 }]) {
			await assert.rejects(one.subscribe(after), hasCode(EngineErrorCode.EventsUnavailable));
		}
		const rest = collect(one, 2);
		await one.subscribe({ streamId, seq: 8 });
		assert.deepStrictEqual((await rest).map(event => event.seq), [9, 10]);
	});

	test('a client that stops reading holds nobody up and gets everything when it reads again', async () => {
		await listen();
		const slow = await rawClient();
		await slow.hello();
		await slow.request('events.subscribe', {});
		slow.socket.pause();

		const fast = await client();
		const received = collect(fast, 300);
		await fast.subscribe();
		append(300, 10_000); // 3 MB, far more than the system buffers
		assert.strictEqual((await received).length, 300);

		slow.socket.resume();
		const seqs: number[] = [];
		for (let i = 0; i < 300; i++) {
			seqs.push((await slow.next<IEventMessage>()).params.seq);
		}
		assert.deepStrictEqual(seqs, numbers(1, 300));
	});

	test('a client that stops reading for too long is disconnected, the others are not', async () => {
		await listen(100_000);
		const slow = await rawClient();
		await slow.hello();
		await slow.request('events.subscribe', {});
		slow.socket.pause();

		const fast = await client();
		await fast.subscribe();
		for (let round = 0; round < 60; round++) { // 3 MB in all; only the last 100 KB are kept
			const received = Event.toPromise(fast.onDidReceiveEvent);
			append(1, 50_000);
			await received;
		}

		slow.socket.resume();
		await slow.closed;
		assert.match(logged.join(), /disconnected "raw": it read too slowly/);
		await fast.subscribe();
	});

	test('stops within its time limit even when a client does not read', async () => {
		await listen();
		const slow = await rawClient();
		await slow.hello();
		await slow.request('events.subscribe', {});
		slow.socket.pause();
		append(300, 10_000);

		const start = Date.now();
		await server!.close();
		server = undefined;
		assert.ok(Date.now() - start < 3_000);
		assert.strictEqual(fs.existsSync(socketFile), false);
	});

	test('a method without a result still answers, and a failing listener does not end the connection', async () => {
		const problems: string[] = [];
		let connection: EngineConnection | undefined;
		const plain = createServer(socket => {
			connection = new EngineConnection(
				socket,
				{ handleRequest: async () => undefined, handleNotification: () => { throw new Error('boom'); } },
				(message, error) => problems.push(`${message}: ${(error as Error).message}`),
			);
		});
		await new Promise<void>(resolve => plain.listen(socketFile, resolve));
		try {
			const raw = await rawClient();
			raw.socket.write('{"jsonrpc":"2.0","method":"any.notification"}\n');
			assert.deepStrictEqual(await raw.request('any.method'), { jsonrpc: '2.0', id: 1, result: null });
			assert.deepStrictEqual(problems, ['could not handle a message: boom']);
			await connection!.end(1_000);
		} finally {
			connection?.dispose();
			await new Promise<void>(resolve => plain.close(() => resolve()));
		}
	});

	test('a request fails when the connection is lost, before or after it was sent', async () => {
		const silent = createServer(socket => {
			let answered = false;
			socket.on('data', () => {
				if (answered) {
					socket.destroy();
				} else {
					answered = true;
					socket.write('{"jsonrpc":"2.0","id":1,"result":{}}\n');
				}
			});
		});
		await new Promise<void>(resolve => silent.listen(socketFile, resolve));
		try {
			const one = await client();
			const closed = Event.toPromise(one.onDidClose);
			await assert.rejects(one.subscribe(), EngineConnectionClosedError);
			await closed;
			await assert.rejects(one.subscribe(), EngineConnectionClosedError);
		} finally {
			await new Promise<void>(resolve => silent.close(() => resolve()));
		}
	});
});
