/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { AgentId } from '../../common/engine/engineAgent.js';
import { ISqlAccess } from './engineDatabase.js';
import { maskSecrets, maskSecretsIn } from './engineSecrets.js';

/** What the audit log records (05-6). */
export interface IAuditEntry {
	readonly taskId?: number;
	readonly runId?: number;
	/** Who did it, or who decided it. */
	readonly actor: 'engine' | AgentId;
	/** `permission`, `push` and `merge` are decisions; the detail says which. */
	readonly action: 'run' | 'command' | 'file_read' | 'file_write' | 'permission' | 'push' | 'merge';
	/** The command, the file, the branch. */
	readonly target?: string;
	readonly detail?: Readonly<Record<string, unknown>>;
}

/** In characters. A command can have a whole file in it. */
const MAX_TARGET = 64 * 1024;

/** Writes to the `audit` table, without secrets. Nothing in it can be changed or deleted afterwards. */
export class AuditLog {

	constructor(private readonly database: ISqlAccess) { }

	/** Resolves when the entry is stored. Whoever acts must wait for that, and must not act if it fails. */
	async record(entry: IAuditEntry): Promise<void> {
		let target = entry.target === undefined ? null : maskSecrets(entry.target);
		if (target && target.length > MAX_TARGET) {
			target = `${target.slice(0, MAX_TARGET)} (${target.length - MAX_TARGET} more characters)`;
		}
		await this.database.run('INSERT INTO audit (ts, task_id, run_id, actor, action, target, detail) VALUES (?, ?, ?, ?, ?, ?, ?)',
			new Date().toISOString(), entry.taskId ?? null, entry.runId ?? null, entry.actor, entry.action, target,
			entry.detail ? JSON.stringify(maskSecretsIn(entry.detail)) : null);
	}
}
