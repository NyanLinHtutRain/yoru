/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { JsonRpcError } from '../../../base/common/jsonRpcProtocol.js';
import { AgentId } from '../../common/engine/engineAgent.js';
import { EngineErrorCode } from '../../common/engine/engineProtocol.js';
import { INewTask, ITask } from '../../common/engine/engineTask.js';
import { TaskError } from './engineTasks.js';

/** What clients can ask for. `Scheduler` does it. */
export interface ITaskRequests {
	add(task: INewTask): Promise<ITask>;
	list(): Promise<readonly ITask[]>;
	stop(taskId: number): Promise<ITask>;
	pause(taskId: number): Promise<ITask>;
	resume(taskId: number): Promise<ITask>;
	retry(taskId: number): Promise<ITask>;
}

/** Checks what a client sent, and answers it. */
export async function handleTaskRequest(tasks: ITaskRequests, method: `tasks.${keyof ITaskRequests}`, params: Record<string, unknown>): Promise<ITask | readonly ITask[]> {
	try {
		switch (method) {
			case 'tasks.add': return await tasks.add(readNewTask(params));
			case 'tasks.list': return await tasks.list();
			case 'tasks.stop': return await tasks.stop(readTaskId(params));
			case 'tasks.pause': return await tasks.pause(readTaskId(params));
			case 'tasks.resume': return await tasks.resume(readTaskId(params));
			case 'tasks.retry': return await tasks.retry(readTaskId(params));
		}
	} catch (error) {
		throw error instanceof TaskError ? new JsonRpcError(EngineErrorCode.TaskRefused, error.message) : error;
	}
}

function readTaskId({ taskId }: Record<string, unknown>): number {
	if (!isId(taskId)) {
		throw new JsonRpcError(EngineErrorCode.InvalidParams, 'taskId must be the number of a task.');
	}
	return taskId;
}

function readNewTask(params: Record<string, unknown>): INewTask {
	const optional = (name: keyof INewTask) => {
		const value = params[name];
		if (value !== undefined && (typeof value !== 'string' || !value.trim())) {
			throw new JsonRpcError(EngineErrorCode.InvalidParams, `${name} must be a text that is not empty.`);
		}
		return value;
	};
	const required = (name: keyof INewTask) => {
		const value = optional(name);
		if (value === undefined) {
			throw new JsonRpcError(EngineErrorCode.InvalidParams, `A task needs a ${name}.`);
		}
		return value;
	};
	const { dependsOn } = params;
	if (dependsOn !== undefined && !(Array.isArray(dependsOn) && dependsOn.every(isId))) {
		throw new JsonRpcError(EngineErrorCode.InvalidParams, 'dependsOn must be a list with the numbers of tasks.');
	}
	return {
		repo: required('repo'),
		title: required('title'),
		prompt: required('prompt'),
		type: required('type'),
		dependsOn,
		batch: optional('batch'),
		specRef: optional('specRef'),
		trackerRef: optional('trackerRef'),
		agent: optional('agent') as AgentId | undefined, // whoever adds the task checks whether it exists
		model: optional('model'),
	};
}

function isId(value: unknown): value is number {
	return Number.isSafeInteger(value) && (value as number) > 0;
}
