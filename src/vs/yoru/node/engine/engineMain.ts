/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import minimist from 'minimist';
import { DeferredPromise, raceTimeout } from '../../../base/common/async.js';
import { isAbsolute, normalize } from '../../../base/common/path.js';
import { EngineAlreadyRunningError, EngineProcess } from './engineProcess.js';
import { getDefaultEngineDataDir } from './enginePaths.js';

/**
 * Entry point of the YORU engine process. See `README.md` in this folder for how to start it.
 */

const enum ExitCode {
	Ok = 0,
	Failed = 1,
	BadArguments = 2,
	AlreadyRunning = 3,
}

const STOP_TIMEOUT = 5_000;

const USAGE = 'Usage: engineMain [--data-dir <absolute path>]';

function parseDataDir(argv: string[], isDev: boolean): string | undefined {
	let valid = true;
	const args = minimist<{ 'data-dir'?: string | string[] }>(argv, {
		string: ['data-dir'],
		unknown: () => valid = false,
	});
	const dataDir = args['data-dir'];
	if (!valid || Array.isArray(dataDir)) {
		return undefined;
	}
	if (dataDir === undefined) {
		return getDefaultEngineDataDir(isDev);
	}
	return isAbsolute(dataDir) ? normalize(dataDir) : undefined;
}

/** Waits for the message to be written: `process.exit` alone can cut it off. */
async function exit(code: ExitCode, message?: string): Promise<never> {
	if (message) {
		await raceTimeout(new Promise<void>(resolve => process.stderr.write(`${message}\n`, () => resolve())), 1_000);
	}
	process.exit(code);
}

async function main(): Promise<void> {
	const isDev = !!process.env['VSCODE_DEV'];

	// These say how to start this process. Agents started by the engine must not inherit them.
	for (const name of ['ELECTRON_RUN_AS_NODE', 'VSCODE_ESM_ENTRYPOINT', 'VSCODE_HANDLES_UNCAUGHT_ERRORS', 'VSCODE_DEV']) {
		delete process.env[name];
	}

	// The engine outlives whoever started it, and then nobody reads its output any more.
	process.stdout.on('error', () => { });
	process.stderr.on('error', () => { });

	let engine: EngineProcess | undefined;
	const onFatalError = async (error: unknown) => {
		await raceTimeout(engine?.logCrash(error) ?? Promise.resolve(), 1_000);
		await exit(ExitCode.Failed, `The YORU engine crashed: ${error instanceof Error ? error.stack : error}`);
	};
	process.on('uncaughtException', onFatalError);
	process.on('unhandledRejection', onFatalError);

	// Listen before starting, so a signal during the start still stops the engine cleanly.
	const stopRequested = new DeferredPromise<string>();
	for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) {
		process.on(signal, () => void stopRequested.complete(signal));
	}

	const dataDir = parseDataDir(process.argv.slice(2), isDev);
	if (!dataDir) {
		return exit(ExitCode.BadArguments, USAGE);
	}

	// Nothing else keeps the process alive until the engine has a server.
	const keepAlive = setInterval(() => { }, 0x7fffffff);

	try {
		engine = await EngineProcess.start(dataDir);
	} catch (error) {
		if (error instanceof EngineAlreadyRunningError) {
			return exit(ExitCode.AlreadyRunning, error.message);
		}
		return exit(ExitCode.Failed, `The YORU engine could not start: ${error instanceof Error ? error.message : error}`);
	}
	process.stdout.write(`YORU engine started (pid ${process.pid}, data ${dataDir})\n`);

	const reason = await stopRequested.p;
	const stopped = await raceTimeout(engine.stop(reason).then(() => true), STOP_TIMEOUT);
	clearInterval(keepAlive);
	return stopped ? exit(ExitCode.Ok) : exit(ExitCode.Failed, `The YORU engine did not stop within ${STOP_TIMEOUT} ms.`);
}

void main();
