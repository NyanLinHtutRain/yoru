/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { Emitter, Event } from '../../../base/common/event.js';
import { Disposable } from '../../../base/common/lifecycle.js';
import { isAbsolute } from '../../../base/common/path.js';
import { AgentEvent, AgentId } from '../../common/engine/engineAgent.js';
import { IEngineEventTypes } from '../../common/engine/engineProtocol.js';
import { INewTask, ITask, TaskState, TaskStatus } from '../../common/engine/engineTask.js';
import { EngineDatabase, ISqlAccess, SqlValue } from './engineDatabase.js';
import { EngineEvents } from './engineEvents.js';
import { findRepo, readRepoFacts } from './engineRepos.js';
import { maskSecrets } from './engineSecrets.js';
import { TaskGraph } from './engineTaskGraph.js';
import { assertTaskMove } from './engineTaskMoves.js';

/** Something that cannot be done with a task. The message says why, for the user. */
export class TaskError extends Error { }

/** A queued task, with what its next run needs. */
export interface IQueuedTask {
	readonly id: number;
	readonly prompt: string;
	/** `undefined` when the task does not name one. */
	readonly agent: AgentId | undefined;
	readonly model: string | undefined;
	/** The agent's conversation to continue. */
	readonly session: string | undefined;
	readonly defaultBranch: string;
}

interface ITaskRow {
	readonly id: number;
	readonly repo: string;
	readonly title: string;
	readonly type: string;
	readonly depends_on: string;
	readonly batch: string | null;
	readonly spec_ref: string | null;
	readonly tracker_ref: string | null;
	readonly agent_hint: AgentId | null;
	readonly model_hint: string | null;
	readonly state: TaskState;
	readonly stop_reason: string | null;
	readonly branch: string | null;
	readonly worktree: string | null;
	readonly pr_number: number | null;
	readonly created_at: string;
}

const DEPENDS_ON = '(SELECT json_group_array(depends_on_task_id) FROM task_deps WHERE task_id = tasks.id) AS depends_on';

/** The events that are kept in the database. */
type StoredEventType = 'task.added' | 'task.changed' | 'run.started' | 'run.event';

/** In characters. A client refuses messages that are far longer, and an agent can print a whole file in one line. */
const MAX_TEXT = 1024 * 1024;

/**
 * The tasks in the database, and everything that happens to them. Each change is stored first, together
 * with an event for the task's history, and then sent to the clients.
 *
 * It starts nothing. See `Scheduler` for that.
 */
export class EngineTasks extends Disposable {

	private readonly _onDidChange = this._register(new Emitter<void>());
	/** A task was added, or has a new state. */
	readonly onDidChange: Event<void> = this._onDidChange.event;

	/** Only in memory: a pause does not outlive the engine that holds it. */
	private readonly paused = new Set<number>();

	constructor(private readonly database: EngineDatabase, private readonly events: EngineEvents) {
		super();
	}

	/** @throws {TaskError} */
	async add(task: INewTask): Promise<ITask> {
		const repoId = await this.addRepo(task.repo);
		const added = await this.database.transaction(async transaction => {
			const batchId = task.batch === undefined ? null : await this.addBatch(transaction, task.batch);
			const { lastId } = await transaction.run(`
				INSERT INTO tasks (repo_id, batch_id, spec_ref, tracker_ref, title, prompt, type, agent_hint, model_hint, state, created_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?)`,
				repoId, batchId, task.specRef ?? null, task.trackerRef ?? null, maskSecrets(task.title), maskSecrets(task.prompt), task.type,
				task.agent ?? null, task.model ?? null, new Date().toISOString());
			for (const dependency of new Set(task.dependsOn)) {
				if (dependency === lastId || !await transaction.get('SELECT id FROM tasks WHERE id = ?', dependency)) {
					throw new TaskError(`Task ${dependency} does not exist, so no task can depend on it.`);
				}
				await transaction.run('INSERT INTO task_deps (task_id, depends_on_task_id) VALUES (?, ?)', lastId, dependency);
			}
			const added = (await this.read(transaction, lastId))!;
			await this.store(transaction, 'task.added', { task: added }, lastId);
			return added;
		});
		this.events.append('task.added', { task: added });
		this._onDidChange.fire();
		return added;
	}

	/** Every task, the oldest first. */
	async list(): Promise<ITask[]> {
		return (await this.database.all<ITaskRow>(`${SELECT_TASK} ORDER BY tasks.id`)).map(row => this.toTask(row));
	}

	/** @throws {TaskError} when there is no such task. */
	async get(id: number): Promise<ITask> {
		const task = await this.read(this.database, id);
		if (!task) {
			throw new TaskError(`Task ${id} does not exist.`);
		}
		return task;
	}

	/**
	 * Gives a task a new state, if it is still in the state that the caller saw. Otherwise nothing happens
	 * and the result is false: somebody else was faster.
	 *
	 * @throws {IllegalTaskMoveError} if no task may go from one to the other.
	 */
	async move(id: number, from: TaskState, to: TaskStatus): Promise<boolean> {
		const change = await this.database.transaction(transaction => this.change(transaction, id, from, to));
		this.publish(change ? [change] : []);
		return !!change;
	}

	/** Lets every waiting task that can start do so, and stops the ones that never can. */
	async updateWaiting(): Promise<void> {
		this.publish(await this.database.transaction(async transaction => {
			const rows = await transaction.all<Pick<ITaskRow, 'id' | 'state' | 'pr_number' | 'depends_on'>>(`SELECT id, state, pr_number, ${DEPENDS_ON} FROM tasks ORDER BY id`);
			const graph = new TaskGraph(rows.map(row => ({
				id: row.id,
				state: row.state,
				pullRequest: row.pr_number === null ? 'none' : 'open', // nothing closes one yet: task 16 of spec 02
				dependsOn: JSON.parse(row.depends_on),
			})));
			const changes = [];
			for (const { id, reason } of graph.blocked()) {
				changes.push(await this.change(transaction, id, 'waiting', { state: 'stopped', reason }));
			}
			for (const id of graph.ready()) {
				changes.push(await this.change(transaction, id, 'waiting', { state: 'queued' }));
			}
			return changes.filter(change => change !== undefined);
		}));
	}

	/** The tasks that only need a free slot, in the order in which they get one. */
	async queued(): Promise<IQueuedTask[]> {
		const rows = await this.database.all<{ id: number; prompt: string; agent: AgentId | null; model: string | null; session_id: string | null; default_branch: string }>(`
			SELECT tasks.id, prompt, default_branch, session_id,
				CASE WHEN runs.id IS NULL THEN agent_hint ELSE runs.agent END AS agent,
				CASE WHEN runs.id IS NULL THEN model_hint ELSE runs.model END AS model
			FROM tasks JOIN repos ON repos.id = repo_id LEFT JOIN runs ON runs.id = resume_run_id
			WHERE state = 'queued' ORDER BY tasks.id`);
		return rows.map(row => ({
			id: row.id, prompt: row.prompt, defaultBranch: row.default_branch,
			agent: row.agent ?? undefined, model: row.model ?? undefined, session: row.session_id ?? undefined,
		}));
	}

	/**
	 * Lets a failed or stopped task start again, with a new conversation or the one of its last run.
	 * @throws {TaskError}
	 */
	async restart(id: number, how: 'retry' | 'resume'): Promise<void> {
		const { state } = await this.get(id);
		if (state !== 'failed' && state !== 'stopped') {
			throw new TaskError(`Task ${id} is ${state}. Only a task that failed or was stopped can start again.`);
		}
		const change = await this.database.transaction(async transaction => {
			let run: number | null = null;
			if (how === 'resume') {
				const last = await transaction.get<{ id: number; session_id: string | null }>('SELECT id, session_id FROM runs WHERE task_id = ? ORDER BY id DESC LIMIT 1', id);
				if (!last?.session_id) {
					throw new TaskError(`Task ${id} has no conversation to continue. Retry it instead.`);
				}
				run = last.id;
			}
			await transaction.run('UPDATE tasks SET resume_run_id = ? WHERE id = ? AND state = ?', run, id, state);
			return this.change(transaction, id, state, { state: 'waiting' });
		});
		this.publish(change ? [change] : []);
	}

	async setPaused(id: number, paused: boolean): Promise<void> {
		if (this.paused.has(id) === paused) {
			return;
		}
		if (paused) {
			this.paused.add(id);
		} else {
			this.paused.delete(id);
		}
		const change = { taskId: id, state: 'running' as const, paused };
		await this.store(this.database, 'task.changed', change, id);
		this.events.append('task.changed', change);
	}

	/**
	 * @param session The conversation that the run continues.
	 * @returns the id of the run
	 */
	async startRun(taskId: number, agent: AgentId, model: string | undefined, session: string | undefined): Promise<number> {
		const started = await this.database.transaction(async transaction => {
			const { lastId: runId } = await transaction.run(`INSERT INTO runs (task_id, kind, agent, model, session_id, started_at) VALUES (?, 'work', ?, ?, ?, ?)`,
				taskId, agent, model ?? null, session ?? null, new Date().toISOString());
			const event = { taskId, runId, agent, model, resumed: session !== undefined };
			await this.store(transaction, 'run.started', event, taskId, runId);
			return event;
		});
		this.events.append('run.started', started);
		return started.runId;
	}

	/** Stores what happened in a run, and keeps the run itself up to date. Secrets must be masked already. */
	async addRunEvent(taskId: number, runId: number, event: AgentEvent): Promise<void> {
		const payload = { taskId, runId, event: shorten(event) };
		await this.database.transaction(async transaction => {
			await this.store(transaction, 'run.event', payload, taskId, runId);
			switch (event.type) {
				case 'session':
					await transaction.run('UPDATE runs SET session_id = ? WHERE id = ?', event.id, runId);
					break;
				case 'usage':
					await transaction.run('UPDATE runs SET tokens_in = ?, tokens_out = ?, cost = ? WHERE id = ?', event.tokensIn, event.tokensOut, event.cost ?? null, runId);
					break;
				case 'done':
					await transaction.run('UPDATE runs SET ended_at = ?, exit = ? WHERE id = ?', new Date().toISOString(), event.exit ?? event.outcome, runId);
					break;
			}
		});
		this.events.append('run.event', payload);
	}

	private async addRepo(folder: string): Promise<number> {
		if (!isAbsolute(folder)) {
			throw new TaskError(`The path of the repository must be absolute: ${folder}`);
		}
		const find = (path: string) => this.database.get<{ id: number }>('SELECT id FROM repos WHERE path = ?', path);
		try {
			const path = await findRepo(folder);
			const known = await find(path);
			if (known) {
				return known.id;
			}
			const { remote, defaultBranch } = await readRepoFacts(path);
			await this.database.run('INSERT INTO repos (path, remote, default_branch) VALUES (?, ?, ?) ON CONFLICT (path) DO NOTHING', path, remote, defaultBranch);
			return (await find(path))!.id;
		} catch (error) {
			throw new TaskError(`Cannot use the repository: ${error instanceof Error ? error.message : error}`);
		}
	}

	private async addBatch(transaction: ISqlAccess, name: string): Promise<number> {
		const known = await transaction.get<{ id: number }>('SELECT id FROM batches WHERE name = ? ORDER BY id DESC LIMIT 1', name);
		return known?.id ?? (await transaction.run('INSERT INTO batches (name, created_at) VALUES (?, ?)', name, new Date().toISOString())).lastId;
	}

	/** Stores a new state. `undefined` if the task is not in the state `from` any more. */
	private async change(transaction: ISqlAccess, taskId: number, from: TaskState, to: TaskStatus): Promise<IEngineEventTypes['task.changed'] | undefined> {
		assertTaskMove(from, to);
		const reason = to.state === 'failed' || to.state === 'stopped' ? maskSecrets(to.reason) : undefined;
		const { changes } = await transaction.run('UPDATE tasks SET state = ?, stop_reason = ? WHERE id = ? AND state = ?', to.state, reason ?? null, taskId, from);
		if (!changes) {
			return undefined;
		}
		const change = { taskId, state: to.state, reason, paused: false };
		await this.store(transaction, 'task.changed', change, taskId);
		return change;
	}

	private publish(changes: readonly IEngineEventTypes['task.changed'][]): void {
		for (const change of changes) {
			this.paused.delete(change.taskId);
			this.events.append('task.changed', change);
		}
		if (changes.length) {
			this._onDidChange.fire();
		}
	}

	private async store<T extends StoredEventType>(access: ISqlAccess, type: T, payload: IEngineEventTypes[T], taskId: number, runId?: number): Promise<void> {
		const values: SqlValue[] = [new Date().toISOString(), type, JSON.stringify(payload), taskId, runId ?? null];
		await access.run('INSERT INTO events (ts, type, payload, task_id, run_id) VALUES (?, ?, ?, ?, ?)', ...values);
	}

	private async read(access: ISqlAccess, id: number): Promise<ITask | undefined> {
		const row = await access.get<ITaskRow>(`${SELECT_TASK} WHERE tasks.id = ?`, id);
		return row && this.toTask(row);
	}

	private toTask(row: ITaskRow): ITask {
		return {
			id: row.id,
			repo: row.repo,
			title: row.title,
			type: row.type,
			dependsOn: JSON.parse(row.depends_on),
			batch: row.batch ?? undefined,
			specRef: row.spec_ref ?? undefined,
			trackerRef: row.tracker_ref ?? undefined,
			agent: row.agent_hint ?? undefined,
			model: row.model_hint ?? undefined,
			state: row.state,
			reason: row.stop_reason ?? undefined,
			paused: this.paused.has(row.id),
			branch: row.branch ?? undefined,
			worktree: row.worktree ?? undefined,
			pullRequest: row.pr_number ?? undefined,
			createdAt: row.created_at,
		};
	}
}

const SELECT_TASK = `
	SELECT tasks.id, repos.path AS repo, title, type, ${DEPENDS_ON}, batches.name AS batch, spec_ref, tracker_ref, agent_hint, model_hint,
		state, stop_reason, branch, worktree, pr_number, tasks.created_at
	FROM tasks JOIN repos ON repos.id = repo_id LEFT JOIN batches ON batches.id = batch_id`;

function shorten(event: AgentEvent): AgentEvent {
	return Object.fromEntries(Object.entries(event).map(([key, value]) => [key, typeof value === 'string' && value.length > MAX_TEXT
		? `${value.slice(0, MAX_TEXT)} (${value.length - MAX_TEXT} more characters)`
		: value])) as unknown as AgentEvent;
}
