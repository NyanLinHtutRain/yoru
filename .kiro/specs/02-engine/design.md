# 02 Engine: design

## Process
- TypeScript on Node, one long-lived process per user, started by YORU (spec 01) or by `yoru-engine` on the command line.
- At most one engine per data folder, guaranteed by a lock that the operating system drops when the process ends. Details: `src/vs/yoru/node/engine/README.md`.
- API: JSON-RPC 2.0 over a local Unix socket; events streamed as notifications, numbered across the whole engine so that a client can continue where it stopped. The same API serves the UI and a CLI (`yoru task add`, `yoru status`).

## Storage (SQLite)
| Table | Key fields |
|---|---|
| repos | id, path, remote, default_branch, policy_ref |
| tasks | id, repo_id, batch_id, spec_ref, tracker_ref (02-5), title, prompt, type, agent_hint, model_hint, state, stop_reason (02-1), branch, worktree, pr_number, head_sha (02-7), resume_run_id (the run whose conversation the next run continues), created_at |
| task_deps | task_id, depends_on_task_id |
| runs | id, task_id, kind (work, ci_fix, merge, review), agent, model, profile_ref (spec 07), session_id (to resume), started_at, ended_at, exit, tokens_in, tokens_out, cost (US dollars) |
| events | seq (across the whole engine), task_id, run_id, ts, type, payload (json) |
| batches | id, name, created_at, summary_path |
| locks | name, holder_run_id, since |
| audit | id, ts, task_id, run_id (05-6), actor, action, target, detail |

- One file, `engine.db`, in the engine's data folder. `@vscode/sqlite3`, which Code-OSS already ships.
- The schema is a list of steps in `src/vs/yoru/node/engine/engineSchema.ts`, and the file stores how many it has been through. A newer engine runs the missing steps in one transaction, after a backup. A database from a newer engine is refused and left as it is.
- `audit` is append-only: the database itself refuses to change, replace or delete an entry.
- A task cannot be failed or stopped without a `stop_reason`.
- Ids are never used again, because the audit log and pull requests refer to them.

## State machine
```
waiting -> queued -> running -> waiting_ci -> merging -> merged
                         \          |  ^          \
                          \         v  |           -> needs_review -> merged | stopped
                           \-> fixing --+
any -> failed | stopped
failed | stopped -> waiting   (retry, resume)
```
- waiting: has unmerged dependencies.
- queued: ready, no free slot (per-agent or total limit).
- "any" is every state in which the task is not over. merged is an end. A failed or stopped task starts again only when the user retries or resumes it, and then waits for its dependencies like a new one. More moves come with later tasks (OQ-30).
- A failed or stopped task with an open PR does not stop the tasks that depend on it, because a person can still merge that PR. They are stopped when the PR is closed, or at once if there is no PR (02-1).
- The moves are in `src/vs/yoru/node/engine/engineTaskMoves.ts`. Change both together.

## Scheduler
After every change of a task, whatever caused it, the scheduler looks at all tasks again: it stops the ones whose dependencies will never be merged, queues the ones that are ready, and gives free slots to queued tasks in the order of their ids. It is in `src/vs/yoru/node/engine/engineScheduler.ts`.
- A task has its slot from before it is `running` until after it has left that state. So waiting for CI uses none. A task whose agent is full does not hold up the next one.
- **Pause**: the task stays `running`, is marked as paused, and keeps its slot, so that it can go on at once. An agent that cannot pause is ended, and resuming starts a new run that continues its conversation. Stopping a task is the way to free the slot.
- **Stop** ends the agent and everything it started. The worktree stays as it is.
- **Resume** of a failed or stopped task continues the conversation of its last run, with the same agent and model. **Retry** starts a new conversation with the task's prompt. Both use the worktree that the task has, with the work in it.
- When the engine stops, its running tasks are stopped and can be resumed. Waiting and queued tasks go on with the next engine.
- Until the router exists (task 13), a task that names no agent goes to the first one the engine has. Until pull requests exist (task 15), a task ends as `stopped` when its agent is done, and says where the work is.
- Each event is stored before clients get it. A text of more than about a million characters is cut in events.
- Known secrets are masked in a task's title and prompt when it is added, so an agent never gets them (AGENTS.md hard rule 4).

## Worktree pool
Per repo, a pool of worktrees under the user's app data folder. Acquire: reuse a free clean worktree, reset to the latest default branch, create the task branch; else create one. Release: only when clean and merged or closed. Same behaviour as the owner's current treehouse-based scripts.
- The pool is separate from treehouse's. A worktree is free when no task has it (`tasks.worktree`).
- "Merged or closed" is checked at release: every commit must be on the default branch, or in the task's PR once that is merged or closed. The worktree is then parked on the default branch, and the task's branch stays with its commits. So a free worktree never has unmerged commits, also after a PR that was closed without merging.
- Acquire checks a free worktree again and leaves it alone if somebody worked in it or locked it.
- Ignored files, such as installed dependencies, stay for the next task.
- The branch is `<type>/<title>` in lower case with only letters, digits and dashes, plus a number if it exists here or on the remote. The remote is `origin`.

## Adapters
The interface, shortened. The full one is in `src/vs/yoru/node/engine/engineAdapter.ts` and `src/vs/yoru/common/engine/engineAgent.ts`.
```ts
interface IAgentAdapter {
  id: 'yoru' | 'agy' | 'claude' | 'opencode' | 'codex' | 'kiro' | `acp:${string}`;
  capabilities(model): IAgentCapabilities;         // mcp, vision, maxContext
  permissions(rules: IAgentRules): IAgentPermissions; // the agent's own settings files, and the rules it cannot enforce
  start(run: IAgentRun): IAgentSession;            // mode, cwd = worktree, prompt, model, session to resume, settingsDir, ask
}
interface IAgentSession {
  events: AsyncIterable<AgentEvent>;               // session, message, tool_call, file_read, file_write, command, usage, output, error, done
  stop(): Promise<void>; pause?(): Promise<void>; resume?(): Promise<void>;
}
```
- `mode` is `work`, or `text` for reviews and summaries: prompt in, text out, no tools.
- `done` is always the last event: finished, failed or stopped. An `error` event says whether the agent is not installed, signed out or out of quota, and what to do.
- Nothing an agent prints is lost, and nothing it prints can end a run: a line that is not in its format becomes an `output` event.
- When a run ends, for whatever reason, every process the agent started ends too, so that nothing goes on in the worktree. How they are found is in `src/vs/yoru/node/engine/engineProcessTree.ts`.
- Only `AgentRunner` starts an adapter, so that no run is without the rules. See "Safety".
- Prefer ACP where the agent supports it (structured events, permission requests, pause and resume).
- Otherwise headless mode with JSON streaming: `agy -p --output-format stream-json`, `claude -p --output-format stream-json`, `opencode run`.
- Lessons from the current scripts: run models that cannot load an MCP server's tools without that server; give each agent explicit access to worktree and repo folders so background runs are never auto-rejected.

## Safety
Until spec 05, the rules are fixed (OQ-25): the denials of 05-3. They are in `src/vs/yoru/node/engine/engineRules.ts`.
- **One gate.** `PolicyGate` decides about every agent request, push and merge. A decision counts only when it is in the audit log: if that cannot be written, the answer is no.
- **Three layers**, because no single one sees everything:
  1. The agent's own settings, made from the rules for each run, outside the worktree, and deleted afterwards. An adapter says which rules its agent cannot enforce, and the user sees that in the run's events.
  2. The agent's permission requests. Each one gets an answer at once.
  3. What the agent reports that it did. Commands and file changes go to the audit log, and one that broke a rule is marked with it.
- **The engine's own push** checks the commits themselves, whatever the agent did: never the default branch, never by force, never a secret file, also if a later commit deletes it.
- **Merging** is always refused until task 18 brings the merge rules.
- A mode that skips all permission requests is refused, unless a test with the real agent shows that its denials still apply.
- Secrets of known formats are masked in events, in the audit log and in the engine's log.
- The rules stop mistakes. They are no sandbox: an agent that may run programs can write one that does what a command may not.
- Stricter than 05-3, because the command alone does not tell more: a push must name its branch, a migration must name its local database, and `aws`, `gcloud` and `az` are forbidden altogether.

## Router
Inputs: task hints, the user's cost order (for example agy free quota, then a Google key, then OpenRouter, then YORU credits), capability needs, quota state, limits. Output: agent and model, or queued. Quota state comes from each agent's usage command where it exists, else from errors (quota exceeded) seen at runtime.

## Pipeline
1. Work run: the prompt tells the agent to stop after opening the PR.
2. Independent review run: different model, diff plus repo rules, no tools.
3. PR via `gh`; body from template.
4. CI monitor: poll check runs for the PR head; no tokens.
5. On failure: fetch failed jobs and log tails; classify (likely flaky, base broken, advisory, branch-caused); for branch-caused, start a ci_fix run; for others, comment and optionally re-run failed jobs once.
6. Merge run or direct merge by policy (spec 05), using the head SHA that passed.

## Summaries
When a batch's last task ends, collect facts (task results, PR states and labels, last comments, open-question diffs) and ask a cheap model for four sections. Facts are attached under the text so nothing depends only on the model.

## Testing
- Unit: state machine, router, dependency resolution, pool.
- Integration: a throwaway local git repo with a bare remote; fake adapters that write files and exit; a fake CI that returns pass, fail or flaky.
- End to end: one real adapter per release against a sandbox GitHub repo.
