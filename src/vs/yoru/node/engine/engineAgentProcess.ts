/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { ChildProcess, spawn } from 'child_process';
import * as fs from 'fs';
import { Readable } from 'stream';
import { AsyncIterableProducer, raceTimeout } from '../../../base/common/async.js';
import { sanitizeProcessEnvironment } from '../../../base/common/processes.js';
import { generateUuid } from '../../../base/common/uuid.js';
import { AgentEvent, AgentProblem, IAgentDone } from '../../common/engine/engineAgent.js';
import { IAgentSession } from './engineAdapter.js';
import { withoutRepository } from './engineGit.js';
import { ProcessTree } from './engineProcessTree.js';

/** The program of an agent, and what to tell the user when it cannot be used. */
export interface IAgentProgram {
	/** As the user knows it, for messages. */
	readonly name: string;
	/** Name of the program, looked up in the PATH, or its absolute path. */
	readonly command: string;
	/** What to do when it is missing. A full sentence. */
	readonly install: string;
	/** What to do when it is signed out. A full sentence. */
	readonly signIn: string;
	/** Finds "you are not signed in" in what a failed run printed outside its own format. */
	readonly signedOut?: RegExp;
}

export interface IAgentCommand {
	readonly args: readonly string[];
	readonly cwd: string;
	/** Written to the program's input. Use it for the prompt: other users of the computer can see `args`. */
	readonly input?: string;
	/** Added to the engine's own environment. */
	readonly env?: NodeJS.ProcessEnv;
	/**
	 * Set it only when a test with the real agent shows that its settings still deny what they should in a
	 * mode that skips permission requests. Without it, such a mode is refused.
	 */
	readonly denialsApplyWithoutRequests?: true;
}

/**
 * Turns one line that the agent printed to its standard output into events. For a line that it does not
 * understand it throws, and the line becomes an `output` event.
 *
 * A `done` event says how the agent sees the result. It is passed on when the process has ended.
 */
export type AgentLineParser = (line: string) => readonly AgentEvent[];

/**
 * For parsers of agents that print one JSON object per line. Throws for everything else, `123` and `null`
 * included. The parser still has to check that the object is one it knows.
 */
export function parseJsonObject(line: string): Record<string, unknown> {
	const value: unknown = JSON.parse(line);
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		throw new Error('Not a JSON object');
	}
	return value as Record<string, unknown>;
}

export interface IAgentProcessOptions {
	/** How long the agent has to end after it was asked to, in milliseconds. */
	readonly grace?: number;
}

/** Options of the known agents that turn their permission system off. */
const SKIPS_PERMISSIONS = /^--?(?:dangerously|allow-dangerously|yolo|skip-permissions|no-permissions|full-auto)|bypassPermissions|danger-full-access/i;

const DEFAULT_GRACE = 5_000;
/** For the last output, when a process we could not find keeps the pipe open. */
const OUTPUT_TIMEOUT = 2_000;
/** In characters. Tools can return whole files in one line. */
const MAX_LINE = 16 * 1024 * 1024;
const MAX_TAIL_LINES = 10;
const MAX_TAIL_LINE = 500;

/** Runs an agent that prints its events line by line. See {@link IAgentSession} for what is promised. */
export function startAgentProcess(program: IAgentProgram, command: IAgentCommand, parse: AgentLineParser, options: IAgentProcessOptions = {}): IAgentSession {
	return new AgentProcess(program, command, parse, options.grace ?? DEFAULT_GRACE);
}

class AgentProcess implements IAgentSession {

	readonly events: AsyncIterable<AgentEvent>;

	private readonly ended: Promise<void>;
	private isStopped = false;
	private tree: ProcessTree | undefined;
	/** The last lines that are not in the agent's format. They usually say why it failed. */
	private readonly tail: string[] = [];
	private hasError = false;
	private result: IAgentDone | undefined;

	constructor(
		private readonly program: IAgentProgram,
		private readonly command: IAgentCommand,
		private readonly parse: AgentLineParser,
		private readonly grace: number,
	) {
		let onEnded: () => void;
		this.ended = new Promise(resolve => onEnded = resolve);
		this.events = new AsyncIterableProducer(async emitter => {
			try {
				emitter.emitOne(await this.run(event => emitter.emitOne(event)));
			} finally {
				onEnded();
			}
		});
	}

	async stop(): Promise<void> {
		this.isStopped = true;
		await this.tree?.stop(this.grace);
		await this.ended;
	}

	private async run(emit: (event: AgentEvent) => void): Promise<IAgentDone> {
		if (this.isStopped) {
			return { type: 'done', outcome: 'stopped' };
		}
		const fail = (problem: AgentProblem, message: string) => emit({ type: 'error', problem, message });

		const skips = this.command.args.find(arg => SKIPS_PERMISSIONS.test(arg));
		if (skips && !this.command.denialsApplyWithoutRequests) {
			fail('other', `${this.program.name} was not started: with ${skips} the safety rules might not apply.`);
			return { type: 'done', outcome: 'failed' };
		}

		const id = generateUuid();
		let child: ChildProcess;
		try {
			child = spawn(this.program.command, this.command.args, {
				cwd: this.command.cwd,
				env: { ...this.environment(), ...ProcessTree.environment(id) },
				stdio: [this.command.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
				detached: true, // its own process group, for `ProcessTree`
			});
		} catch (error) {
			fail('other', `${this.program.name} could not be started: ${error.message}`); // for example, too many arguments
			return { type: 'done', outcome: 'failed' };
		}

		const closed = new Promise<void>(resolve => child.once('close', () => resolve()));
		const exit = new Promise<string>((resolve, reject) => {
			child.once('exit', (code, signal) => resolve(signal ?? String(code)));
			child.on('error', reject);
		});
		if (child.pid !== undefined) {
			this.tree = new ProcessTree(child.pid, id, this.command.cwd);
		}
		child.stdin?.on('error', () => { }); // it ended without reading everything, and its exit code says more
		child.stdin?.end(this.command.input);
		// the streams are missing when the engine has too many files open; `exit` then fails
		const flushOutput = child.stdout && readLines(child.stdout, line => this.onLine(line, emit));
		const flushErrors = child.stderr && readLines(child.stderr, line => this.onOutput(line, emit));

		let exitText: string;
		try {
			exitText = await exit;
		} catch (error) {
			const [problem, message] = await this.whyNotStarted(error);
			fail(problem, message);
			return { type: 'done', outcome: 'failed' };
		}

		const wasStopped = this.isStopped;
		try {
			await this.tree!.stop(this.grace); // the run is over, so nothing it started may go on in the worktree
		} catch (error) {
			fail('other', error.message);
		}
		await raceTimeout(closed, OUTPUT_TIMEOUT);
		child.stdout?.destroy();
		child.stderr?.destroy();
		flushOutput?.();
		flushErrors?.();

		if (wasStopped) {
			return { type: 'done', outcome: 'stopped', exit: exitText };
		}
		const outcome = exitText === '0' ? this.result?.outcome ?? 'finished' : 'failed';
		if (outcome === 'failed' && !this.hasError) {
			const output = this.tail.join('\n');
			if (this.program.signedOut?.test(output)) {
				fail('signed_out', `${this.program.name} is not signed in. ${this.program.signIn}`);
			} else {
				fail('other', `${this.program.name} failed (${/^\d/.test(exitText) ? `exit code ${exitText}` : exitText})${output ? `:\n${output}` : ' and did not say why.'}`);
			}
		}
		return { type: 'done', outcome, exit: this.result?.exit ?? exitText };
	}

	/** Without what belongs to the engine's own process, or to a git hook that it was started from. */
	private environment(): NodeJS.ProcessEnv {
		const env = withoutRepository(process.env);
		sanitizeProcessEnvironment(env);
		return { ...env, ...this.command.env };
	}

	private async whyNotStarted(error: NodeJS.ErrnoException): Promise<[AgentProblem, string]> {
		const { name, command, install } = this.program;
		if (error.code === 'ENOENT') { // also when the folder is missing
			const folder = await fs.promises.stat(this.command.cwd).catch(() => undefined);
			return folder?.isDirectory()
				? ['not_installed', `${name} was not found (\`${command}\`). ${install} If it is installed, its folder is missing in the PATH of the engine.`]
				: ['other', `${name} could not be started: there is no folder ${this.command.cwd}`];
		}
		return ['other', `${name} could not be started: ${error.message}`];
	}

	private onLine(line: string, emit: (event: AgentEvent) => void): void {
		let events: readonly AgentEvent[];
		try {
			events = this.parse(line);
		} catch {
			this.onOutput(line, emit);
			return;
		}
		for (const event of events) {
			if (event.type === 'done') {
				this.result = event;
			} else {
				this.hasError ||= event.type === 'error';
				emit(event);
			}
		}
	}

	private onOutput(text: string, emit: (event: AgentEvent) => void): void {
		this.tail.push(text.slice(0, MAX_TAIL_LINE));
		if (this.tail.length > MAX_TAIL_LINES) {
			this.tail.shift();
		}
		emit({ type: 'output', text });
	}
}

/** Gives every line that is not empty. The returned function gives what came after the last line break. */
function readLines(stream: Readable, onLine: (line: string) => void): () => void {
	let parts: string[] = [];
	let length = 0;
	const flush = () => {
		const line = length > MAX_LINE ? `(a line of ${length} characters was left out)` : parts.join('');
		parts = [];
		length = 0;
		if (line.trim()) {
			onLine(line.endsWith('\r') ? line.slice(0, -1) : line);
		}
	};
	stream.setEncoding('utf8'); // keeps characters whole that are split between two chunks
	stream.on('error', () => { }); // what was read counts; the exit code says the rest
	stream.on('data', (chunk: string) => {
		let start = 0;
		while (true) {
			const end = chunk.indexOf('\n', start);
			const part = chunk.slice(start, end === -1 ? undefined : end);
			length += part.length;
			if (length <= MAX_LINE) {
				parts.push(part);
			} else {
				parts = [];
			}
			if (end === -1) {
				return;
			}
			flush();
			start = end + 1;
		}
	});
	return flush;
}
