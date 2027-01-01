/*---------------------------------------------------------------------------------------------
 *  Copyright (c) 2026 Nyan Lin Htut Rain. All rights reserved.
 *  Licensed under the MIT License. See LICENSE-YORU.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The engine's tables, as the steps that lead to them. Step 1 is the first entry; the number of steps
 * a database has been through is its version.
 *
 * To change the tables, add a step at the end. Never change a step that has been merged: databases
 * that went through it would stay different from new ones.
 *
 * - Ids are AUTOINCREMENT so that they are never used again: the audit log names things by id.
 * - Times are ISO 8601 in UTC, as in events.
 */
export const ENGINE_SCHEMA: readonly string[] = [
	`
	CREATE TABLE repos (
		id             INTEGER PRIMARY KEY AUTOINCREMENT,
		path           TEXT NOT NULL UNIQUE,
		remote         TEXT, -- never with a password or token in it
		default_branch TEXT NOT NULL,
		policy_ref     TEXT
	) STRICT;

	CREATE TABLE batches (
		id           INTEGER PRIMARY KEY AUTOINCREMENT,
		name         TEXT NOT NULL,
		created_at   TEXT NOT NULL,
		summary_path TEXT
	) STRICT;

	CREATE TABLE tasks (
		id          INTEGER PRIMARY KEY AUTOINCREMENT,
		repo_id     INTEGER NOT NULL REFERENCES repos (id),
		batch_id    INTEGER REFERENCES batches (id),
		spec_ref    TEXT,
		tracker_ref TEXT, -- id in the user's issue tracker, for the PR body
		title       TEXT NOT NULL,
		prompt      TEXT NOT NULL,
		type        TEXT NOT NULL, -- first part of the branch name: feat, fix, ...
		agent_hint  TEXT,
		model_hint  TEXT,
		state       TEXT NOT NULL CHECK (state IN (
			'waiting', 'queued', 'running', 'waiting_ci', 'fixing', 'merging', 'needs_review', 'merged', 'failed', 'stopped'
		)),
		stop_reason TEXT, -- why it failed or was stopped
		branch      TEXT,
		worktree    TEXT,
		pr_number   INTEGER,
		head_sha    TEXT, -- the commit whose checks count; only this one may be merged
		created_at  TEXT NOT NULL,
		CHECK (state NOT IN ('failed', 'stopped') OR stop_reason IS NOT NULL)
	) STRICT;
	CREATE INDEX tasks_by_state ON tasks (state);
	CREATE INDEX tasks_by_batch ON tasks (batch_id);

	CREATE TABLE task_deps (
		task_id            INTEGER NOT NULL REFERENCES tasks (id),
		depends_on_task_id INTEGER NOT NULL REFERENCES tasks (id),
		PRIMARY KEY (task_id, depends_on_task_id),
		CHECK (task_id <> depends_on_task_id)
	) STRICT, WITHOUT ROWID;
	CREATE INDEX task_deps_by_dependency ON task_deps (depends_on_task_id);

	CREATE TABLE runs (
		id          INTEGER PRIMARY KEY AUTOINCREMENT,
		task_id     INTEGER NOT NULL REFERENCES tasks (id),
		kind        TEXT NOT NULL CHECK (kind IN ('work', 'ci_fix', 'merge', 'review')),
		agent       TEXT NOT NULL,
		model       TEXT,
		profile_ref TEXT,
		session_id  TEXT, -- the agent's own id for the conversation, to resume it
		started_at  TEXT NOT NULL,
		ended_at    TEXT,
		exit        TEXT, -- how it ended: an exit code, a signal, or the agent's own word for it
		tokens_in   INTEGER,
		tokens_out  INTEGER,
		cost        REAL -- in US dollars, as the agent reports it
	) STRICT;
	CREATE INDEX runs_by_task ON runs (task_id);

	CREATE TABLE events (
		seq     INTEGER PRIMARY KEY AUTOINCREMENT,
		run_id  INTEGER REFERENCES runs (id), -- NULL for events of the engine itself
		ts      TEXT NOT NULL,
		type    TEXT NOT NULL,
		payload TEXT NOT NULL CHECK (json_valid(payload))
	) STRICT;
	CREATE INDEX events_by_run ON events (run_id);

	CREATE TABLE locks (
		name          TEXT PRIMARY KEY,
		holder_run_id INTEGER REFERENCES runs (id), -- NULL when a person holds it
		since         TEXT NOT NULL
	) STRICT, WITHOUT ROWID;

	-- Append-only. No foreign keys: an entry must be possible, and stay, whatever happens to the rest.
	CREATE TABLE audit (
		id      INTEGER PRIMARY KEY AUTOINCREMENT,
		ts      TEXT NOT NULL,
		task_id INTEGER,
		run_id  INTEGER,
		actor   TEXT NOT NULL,
		action  TEXT NOT NULL,
		target  TEXT,
		detail  TEXT
	) STRICT;
	CREATE INDEX audit_by_task ON audit (task_id);
	CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit BEGIN
		SELECT RAISE(ABORT, 'audit is append-only');
	END;
	CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit BEGIN
		SELECT RAISE(ABORT, 'audit is append-only');
	END;
	-- INSERT OR REPLACE deletes the old row without running the trigger above.
	CREATE TRIGGER audit_no_replace BEFORE INSERT ON audit WHEN EXISTS (SELECT 1 FROM audit WHERE id = NEW.id) BEGIN
		SELECT RAISE(ABORT, 'audit is append-only');
	END;
	`,
	`
	ALTER TABLE tasks ADD COLUMN resume_run_id INTEGER REFERENCES runs (id); -- the next run continues the conversation of this one
	ALTER TABLE events ADD COLUMN task_id INTEGER REFERENCES tasks (id); -- a change of a task belongs to no run
	CREATE INDEX events_by_task ON events (task_id);
	`,
];
