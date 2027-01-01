/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { DeferredPromise } from '../../../base/common/async.js';
import { IAgentDone } from '../../common/engine/engineAgent.js';
import { TaskStatus } from '../../common/engine/engineTask.js';
import { IAgentAdapter, IAgentSession } from './engineAdapter.js';
import { AgentRunner } from './engineAgentRunner.js';
import { IEngineLog } from './engineLog.js';
import { EngineTasks, IQueuedTask, TaskError } from './engineTasks.js';
import { WorktreePool } from './engineWorktrees.js';

/** What the agent is told when it goes on with a conversation that was interrupted. It has the task already. */
const CONTINUE_PROMPT = 'You were interrupted. Look at what is already done in this folder, then continue with the task and finish it.';

/** What a job works with. */
export interface IJobContext {
	readonly tasks: EngineTasks;
	readonly worktrees: WorktreePool;
	readonly runner: AgentRunner;
	readonly log: IEngineLog;
}

interface IRunResult {
	readonly outcome: IAgentDone['outcome'];
	/** What the agent said went wrong. */
	readonly error: string | undefined;
	readonly session: string | undefined;
}

interface IPause {
	/** The agent itself is paused. Otherwise its process was ended. */
	isHeld: boolean;
	/** The process has ended, and nothing happens until the pause is over. */
	readonly parked: DeferredPromise<void>;
	readonly over: DeferredPromise<void>;
}

/**
 * One task from the moment it has a slot until its agent is done: prepares the worktree, runs the agent,
 * and can be paused and stopped at any time. A pause can make it more than one run.
 */
export class Job {

	private readonly _ended = new DeferredPromise<void>();
	private readonly stopped = new DeferredPromise<void>();
	private stopReason: string | undefined;
	private pausing: IPause | undefined;
	private session: IAgentSession | undefined;
	/** The agent was ended for a pause, and not because the task is over. */
	private isInterrupted = false;
	private isAgentDone = false;

	constructor(readonly task: IQueuedTask, readonly adapter: IAgentAdapter, private readonly context: IJobContext) { }

	get isStopped(): boolean {
		return this.stopReason !== undefined;
	}

	/** Resolves when the job has given its slot back. */
	get ended(): Promise<void> {
		return this._ended.p;
	}

	/** The owner of the job calls it when the slot is free. */
	end(): void {
		void this._ended.complete();
	}

	/** Resolves with the state to give the task, or `undefined` when the agent did its work. Never throws. */
	async work(): Promise<TaskStatus | undefined> {
		try {
			return await this.doWork();
		} catch (error) {
			this.context.log.error(`task ${this.task.id} failed`, error);
			return { state: 'failed', reason: error instanceof Error ? error.message : String(error) };
		} finally {
			this.isAgentDone = true;
			await this.endPause();
		}
	}

	/**
	 * Ends the agent and everything it started.
	 * @throws if one of its processes could not be ended
	 */
	async stop(reason: string): Promise<void> {
		this.stopReason ??= reason;
		void this.stopped.complete();
		await this.session?.stop();
		await this.ended;
	}

	/** An agent that cannot pause is ended, and {@link resume} continues its conversation in a new run. */
	async pause(): Promise<void> {
		if (this.isAgentDone || this.isStopped) {
			throw new TaskError(`The agent of task ${this.task.id} is done already.`);
		}
		if (this.pausing) {
			return;
		}
		const pausing: IPause = this.pausing = { isHeld: false, parked: new DeferredPromise(), over: new DeferredPromise() };
		const session = this.session;
		await this.context.tasks.setPaused(this.task.id, true);
		if (session?.pause) {
			try {
				await session.pause();
				pausing.isHeld = true;
			} catch (error) {
				await this.endPause();
				throw error;
			}
		} else if (session) {
			this.isInterrupted = true;
			await session.stop();
			await Promise.race([pausing.parked.p, pausing.over.p]);
			if (pausing.over.isSettled && !this.isStopped) {
				throw new TaskError(`The agent of task ${this.task.id} was done before it could be paused.`);
			}
		}
	}

	async resume(): Promise<void> {
		if (!this.pausing) {
			throw new TaskError(`Task ${this.task.id} is not paused.`);
		}
		if (this.pausing.isHeld) {
			await this.session?.resume?.();
		}
		await this.endPause();
	}

	private async endPause(): Promise<void> {
		const pausing = this.pausing;
		if (pausing) {
			this.pausing = undefined;
			try {
				await this.context.tasks.setPaused(this.task.id, false);
			} finally {
				void pausing.over.complete();
			}
		}
	}

	private async doWork(): Promise<TaskStatus | undefined> {
		// Git can wait for the network for minutes. A later run of the task gets what it made.
		const worktree = await Promise.race([this.context.worktrees.acquire(this.task.id), this.stopped.p]);
		let session = this.task.session;
		while (true) {
			while (this.pausing && !this.isStopped) {
				void this.pausing.parked.complete();
				await Promise.race([this.pausing.over.p, this.stopped.p]);
			}
			if (this.stopReason !== undefined || !worktree) {
				return { state: 'stopped', reason: this.stopReason ?? 'It was stopped.' };
			}
			const result = await this.runAgent(worktree.path, session);
			if (this.stopReason !== undefined) {
				return { state: 'stopped', reason: this.stopReason };
			}
			switch (result.outcome) {
				case 'finished':
					return undefined;
				case 'failed':
					return { state: 'failed', reason: result.error ?? 'The agent failed and did not say why.' };
				case 'stopped':
					if (!this.isInterrupted) {
						return { state: 'stopped', reason: result.error ?? 'The agent ended before it was done.' };
					}
					this.isInterrupted = false;
					session = result.session;
			}
		}
	}

	private async runAgent(cwd: string, resume: string | undefined): Promise<IRunResult> {
		const { tasks, runner, log } = this.context;
		const { id: taskId, prompt, model, defaultBranch } = this.task;
		const runId = await tasks.startRun(taskId, this.adapter.id, model, resume);
		const request = { mode: 'work', cwd, model, resume, prompt: resume === undefined ? prompt : CONTINUE_PROMPT } as const;
		const session = this.session = runner.start(this.adapter, request, { taskId, runId, defaultBranch });
		const stop = () => session.stop().catch(error => log.error(`could not end the agent of task ${taskId}`, error));
		if (this.isStopped || this.pausing) { // while the run was being stored
			this.isInterrupted = true;
			void stop();
		}
		let conversation = resume;
		let problem: string | undefined;
		let outcome: IAgentDone['outcome'] = 'failed';
		try {
			for await (const event of session.events) {
				await tasks.addRunEvent(taskId, runId, event);
				switch (event.type) {
					case 'session': conversation = event.id; break;
					case 'error': problem = event.message; break;
					case 'done': outcome = event.outcome; break;
				}
			}
		} catch (error) {
			await stop(); // nobody would hear of what it does
			throw error;
		} finally {
			this.session = undefined;
		}
		return { outcome, error: problem, session: conversation };
	}
}
