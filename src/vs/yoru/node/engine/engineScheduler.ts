/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { SequencerByKey, Throttler } from '../../../base/common/async.js';
import { Disposable } from '../../../base/common/lifecycle.js';
import { AgentId } from '../../common/engine/engineAgent.js';
import { INewTask, ITask, TaskStatus } from '../../common/engine/engineTask.js';
import { IAgentAdapter } from './engineAdapter.js';
import { IJobContext, Job } from './engineJob.js';
import { TaskError } from './engineTasks.js';

/** How many agents may work at the same time. */
export interface IEngineLimits {
	/** All agents together. */
	readonly total: number;
	/** An agent that is not here has only the total limit. */
	readonly agents: Readonly<Partial<Record<AgentId, number>>>;
}

/** Until the user can change them (task 13 of spec 02). */
export const DEFAULT_LIMITS: IEngineLimits = { total: 4, agents: { agy: 2, opencode: 3, claude: 2 } };

/**
 * What happens with a task when its agent is done, and the state it then goes to. The task keeps its slot
 * until this is over. The steps to a pull request come here (tasks 14 and 15 of spec 02).
 */
export type AfterWork = (task: ITask) => Promise<TaskStatus>;

export const endWithoutPullRequest: AfterWork = async task => ({
	state: 'stopped',
	reason: `The agent is done. This engine cannot open pull requests yet, so the work stays on the branch ${task.branch} in ${task.worktree}.`,
});

const STOPPED_BY_USER = 'You stopped it.';
const ENGINE_STOPPED = 'The engine was stopped while the task was running. Resume it to continue.';

/**
 * Decides which task runs when, and lets the user control the ones that do.
 *
 * It looks at all tasks again after every change, wherever that came from. So a merge, a free slot and a
 * new task all go the same way: waiting tasks become queued, and queued tasks get the free slots.
 *
 * A slot belongs to a {@link Job}, from before the task is `running` until after it has left that state.
 * A task that waits for its checks has no job, and so no slot.
 */
export class Scheduler extends Disposable {

	private readonly jobs = new Map<number, Job>();
	private readonly updates = this._register(new Throttler());
	/** One request at a time for each task. */
	private readonly requests = new SequencerByKey<number>();
	private isShutDown = false;

	/** @param adapters The first one is for tasks that do not name an agent, until there is a router (task 13 of spec 02). */
	constructor(
		private readonly context: IJobContext,
		private readonly adapters: readonly IAgentAdapter[],
		private readonly limits: IEngineLimits = DEFAULT_LIMITS,
		private readonly afterWork: AfterWork = endWithoutPullRequest,
	) {
		super();
	}

	/** Starts what can start, now and after every change. */
	start(): void {
		this._register(this.context.tasks.onDidChange(() => this.update()));
		this.update();
	}

	/** Ends every agent. Their tasks are stopped and can be resumed; the others stay as they are. */
	async shutdown(): Promise<void> {
		this.isShutDown = true;
		await this.updates.queue(async () => { }); // one that runs now may still start a job
		await Promise.all([...this.jobs.values()].map(job => job.stop(ENGINE_STOPPED).catch(error =>
			this.context.log.error(`could not end the agent of task ${job.task.id}`, error))));
	}

	/** @throws {TaskError} */
	async add(task: INewTask): Promise<ITask> {
		if (!this.adapterFor(task.agent)) {
			throw new TaskError(noAdapter(task.agent));
		}
		return this.context.tasks.add(task);
	}

	list(): Promise<ITask[]> {
		return this.context.tasks.list();
	}

	/**
	 * Resolves when nothing works on the task any more.
	 * @throws {TaskError} if it is over already
	 */
	stop(id: number): Promise<ITask> {
		return this.request(id, async task => {
			if (isOver(task)) {
				throw new TaskError(`Task ${id} is ${task.state} already.`);
			}
			while (!isOver(task)) {
				await this.jobs.get(id)?.stop(STOPPED_BY_USER);
				task = await this.context.tasks.get(id); // the agent may have been faster
				if (!isOver(task) && !this.jobs.has(id)) {
					await this.context.tasks.move(id, task.state, { state: 'stopped', reason: STOPPED_BY_USER });
					task = await this.context.tasks.get(id);
				}
			}
		});
	}

	/**
	 * The task keeps its slot.
	 * @throws {TaskError} if no agent works on it
	 */
	pause(id: number): Promise<ITask> {
		return this.request(id, async task => {
			const job = this.jobs.get(id);
			if (!job) {
				throw new TaskError(`Task ${id} is ${task.state}. Only a task that an agent works on can be paused.`);
			}
			await job.pause();
		});
	}

	/**
	 * Continues a paused task, or the conversation of one that failed or was stopped.
	 * @throws {TaskError} if there is nothing to continue
	 */
	resume(id: number): Promise<ITask> {
		return this.request(id, async task => {
			const job = this.jobs.get(id);
			await (job && !isOver(task) ? job.resume() : this.context.tasks.restart(id, 'resume'));
		});
	}

	/**
	 * Gives a failed or stopped task to its agent again, as if for the first time. What is in its worktree stays.
	 * @throws {TaskError} if the task is not over
	 */
	retry(id: number): Promise<ITask> {
		return this.request(id, () => this.context.tasks.restart(id, 'retry'));
	}

	/** @returns the task afterwards */
	private request(id: number, body: (task: ITask) => Promise<void>): Promise<ITask> {
		return this.requests.queue(id, async () => {
			await body(await this.context.tasks.get(id));
			return this.context.tasks.get(id);
		});
	}

	private update(): void {
		if (!this.isShutDown) {
			this.updates.queue(() => this.doUpdate()).catch(error => this.context.log.error('could not start the next tasks', error));
		}
	}

	private async doUpdate(): Promise<void> {
		const { tasks } = this.context;
		await tasks.updateWaiting();
		for (const task of await tasks.queued()) {
			if (this.isShutDown || this.jobs.size >= this.limits.total) {
				return;
			}
			if (this.jobs.has(task.id)) { // its last job is about to end, and then we look again
				continue;
			}
			const adapter = this.adapterFor(task.agent);
			if (!adapter) {
				await tasks.move(task.id, 'queued', { state: 'failed', reason: noAdapter(task.agent) });
			} else if (this.countJobs(adapter.id) < (this.limits.agents[adapter.id] ?? Infinity)) {
				const job = new Job(task, adapter, this.context);
				this.jobs.set(task.id, job);
				void this.run(job);
			}
		}
	}

	private async run(job: Job): Promise<void> {
		const { tasks, log } = this.context;
		const { id } = job.task;
		try {
			if (!job.isStopped && await tasks.move(id, 'queued', { state: 'running' })) {
				await tasks.move(id, 'running', await job.work() ?? await this.finish(id));
			}
		} catch (error) {
			log.error(`could not store what happened to task ${id}`, error);
		} finally {
			this.jobs.delete(id);
			job.end();
			this.update();
		}
	}

	private async finish(id: number): Promise<TaskStatus> {
		try {
			return await this.afterWork(await this.context.tasks.get(id));
		} catch (error) {
			this.context.log.error(`task ${id} failed after its agent was done`, error);
			return { state: 'failed', reason: error instanceof Error ? error.message : String(error) };
		}
	}

	private countJobs(agent: AgentId): number {
		return [...this.jobs.values()].filter(job => job.adapter.id === agent).length;
	}

	private adapterFor(agent: AgentId | undefined): IAgentAdapter | undefined {
		return agent === undefined ? this.adapters.at(0) : this.adapters.find(adapter => adapter.id === agent);
	}
}

function isOver(task: ITask): boolean {
	return task.state === 'merged' || task.state === 'failed' || task.state === 'stopped';
}

function noAdapter(agent: AgentId | undefined): string {
	return agent === undefined ? 'This engine has no agent that could do the task.' : `This engine has no agent "${agent}".`;
}
