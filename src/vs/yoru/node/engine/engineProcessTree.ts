/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { execFile } from 'child_process';
import * as fs from 'fs';
import { timeout } from '../../../base/common/async.js';
import { isMacintosh } from '../../../base/common/platform.js';

/** In the environment of an agent and so, unless they remove it, of every process it starts. */
const RUN_VARIABLE = 'YORU_AGENT_RUN';

const CHECK_INTERVAL = 100;
/** How long a killed process has to disappear. */
const KILL_TIMEOUT = 5_000;

export interface IProcess {
	readonly pid: number;
	readonly parent: number;
	readonly group: number;
	/** Since it started, in seconds. */
	readonly age: number;
	readonly isMarked: boolean;
}

/**
 * An agent and every process it started, directly or not.
 *
 * Parents alone are not enough to find them: agents run commands in a shell with a process group of its
 * own, and when that shell starts a server in the background and ends, the server has no parent and no
 * group in common with the agent. So a process belongs to the run if one of these is true:
 * - its parent does;
 * - its process group does, also when the processes that led there are gone;
 * - it has the run's id in its environment;
 * - on macOS, which hides the environment of its own programs such as `/bin/bash`: it lost its parent and
 *   the leader of its group, started after the agent, and works in the run's folder.
 */
export class ProcessTree {

	private readonly groups = new Set<number>();
	private readonly startedAt = Date.now();
	private stopping: Promise<void> | undefined;

	/**
	 * @param leader The agent. It must lead its own process group (`detached` in Node).
	 * @param id The run's id, which nothing else on this computer has.
	 * @param folder Where the agent works.
	 */
	constructor(private readonly leader: number, private readonly id: string, private readonly folder: string) {
		this.groups.add(leader);
	}

	/** What to add to the environment of the agent. */
	static environment(id: string): NodeJS.ProcessEnv {
		return { [RUN_VARIABLE]: id };
	}

	/**
	 * Asks all processes to end, and kills the ones that still run after `grace` milliseconds.
	 * @throws if some still run after that
	 */
	stop(grace: number): Promise<void> {
		return this.stopping ??= this.doStop(grace);
	}

	private async doStop(grace: number): Promise<void> {
		const start = Date.now();
		const asked = new Set<number>();
		while (true) {
			let running: number[];
			try {
				running = await this.find();
			} catch (error) {
				signal(-this.leader, 'SIGKILL'); // the best that is possible without the list
				throw error;
			}
			if (!running.length) {
				return;
			}
			const elapsed = Date.now() - start;
			if (elapsed > grace + KILL_TIMEOUT) {
				throw new Error(`These processes could not be ended: ${running.join(', ')}`);
			}
			for (const pid of running) {
				if (elapsed > grace) {
					signal(pid, 'SIGKILL');
				} else if (!asked.has(pid)) {
					asked.add(pid);
					signal(pid, 'SIGTERM');
				}
			}
			await timeout(CHECK_INTERVAL);
		}
	}

	private async find(): Promise<number[]> {
		const processes = await listProcesses(this.id);
		const found = collectRun(processes, this.groups);
		if (!isMacintosh) {
			return found;
		}
		const orphans = findOrphans(processes, found, (Date.now() - this.startedAt) / 1000);
		if (!orphans.length) {
			return found;
		}
		const folder = await fs.promises.realpath(this.folder).catch(() => this.folder);
		const folders = await listFolders(orphans.map(({ pid }) => pid));
		for (const { pid, group } of orphans) {
			if (`${folders.get(pid)}/`.startsWith(`${folder}/`)) {
				this.groups.add(group);
			}
		}
		return collectRun(processes, this.groups);
	}
}

/** The processes that belong to a run by their id, parent or group. Adds the groups they are in to `groups`. */
export function collectRun(processes: readonly IProcess[], groups: Set<number>): number[] {
	const found = new Set<number>();
	let before: number;
	do {
		before = found.size;
		for (const { pid, parent, group, isMarked } of processes) {
			if (!found.has(pid) && (isMarked || found.has(parent) || groups.has(group))) {
				found.add(pid);
				groups.add(group);
			}
		}
	} while (found.size > before);
	return [...found];
}

/**
 * The processes outside `found` that could be part of a run that started `runAge` seconds ago: their
 * parent and the leader of their group are gone, and they are not older. The folder has to decide.
 */
export function findOrphans(processes: readonly IProcess[], found: readonly number[], runAge: number): IProcess[] {
	const running = new Set(processes.map(({ pid }) => pid));
	return processes.filter(({ pid, parent, group, age }) =>
		parent === 1 && !running.has(group) && !found.includes(pid) && age <= runAge + 1); // ages are in whole seconds
}

function signal(pid: number, name: 'SIGTERM' | 'SIGKILL'): void {
	try {
		process.kill(pid, name);
	} catch {
		// it is gone, or belongs to another user and is reported in the end
	}
}

/** The output has the environment of the user's processes in it: never log it or put it in an error. */
function listProcesses(id: string): Promise<IProcess[]> {
	const columns = 'pid=,ppid=,pgid=,etime=,stat=,command=';
	return new Promise((resolve, reject) => {
		execFile('/bin/ps', isMacintosh ? ['-axEww', '-o', columns] : ['axeww', '-o', columns], { maxBuffer: 256 * 1024 * 1024 }, (error, stdout) => {
			if (error) {
				reject(new Error(`Could not list the processes: ps failed (${error.code ?? error.signal})`));
			} else {
				resolve(parseProcesses(stdout, id));
			}
		});
	});
}

/** @param output One process per line: pid, parent, group, age as `[[days-]hours:]minutes:seconds`, state, command and environment. */
export function parseProcesses(output: string, id: string): IProcess[] {
	const mark = `${RUN_VARIABLE}=${id}`;
	const processes: IProcess[] = [];
	for (const line of output.split('\n')) {
		const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(?:(\d+)-)?([\d:]+)\s+(\S+)/.exec(line);
		if (match && !match[6].startsWith('Z')) { // Z: it has ended, but its parent has not noticed yet
			const age = Number(match[4] ?? 0) * 86400 + match[5].split(':').reduce((total, part) => total * 60 + Number(part), 0);
			processes.push({ pid: Number(match[1]), parent: Number(match[2]), group: Number(match[3]), age, isMarked: line.includes(mark) });
		}
	}
	return processes;
}

/** The folders that processes work in. */
function listFolders(pids: readonly number[]): Promise<Map<number, string>> {
	return new Promise(resolve => {
		// it fails when one of them has ended meanwhile, but still prints the others
		execFile('/usr/sbin/lsof', ['-a', '-w', '-d', 'cwd', '-Fpn', '-p', pids.join(',')], (_error, stdout) => {
			const folders = new Map<number, string>();
			let pid = 0;
			for (const line of stdout.split('\n')) {
				if (line.startsWith('p')) {
					pid = Number(line.slice(1));
				} else if (line.startsWith('n')) {
					folders.set(pid, line.slice(1));
				}
			}
			resolve(folders);
		});
	});
}
