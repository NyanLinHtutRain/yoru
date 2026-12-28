# 02 Engine: design

## Process
- TypeScript on Node, one long-lived process per user, started by YORU (spec 01) or by `yoru-engine` on the command line.
- At most one engine per data folder, guaranteed by a lock that the operating system drops when the process ends. Details: `src/vs/yoru/node/engine/README.md`.
- API: JSON-RPC 2.0 over a local Unix socket; events streamed as notifications, numbered across the whole engine so that a client can continue where it stopped. The same API serves the UI and a CLI (`yoru task add`, `yoru status`).

## Storage (SQLite)
| Table | Key fields |
|---|---|
| repos | id, path, remote, default_branch, policy_ref |
| tasks | id, repo_id, batch_id, spec_ref, title, prompt, type, agent_hint, model_hint, state, branch, worktree, pr_number, created_at |
| task_deps | task_id, depends_on_task_id |
| runs | id, task_id, kind (work, ci_fix, merge, review), agent, model, profile_ref (spec 07), started_at, ended_at, exit, tokens_in, tokens_out, cost |
| events | seq (across the whole engine), run_id, ts, type, payload (json) |
| batches | id, name, created_at, summary_path |
| locks | name, holder_run_id, since |
| audit | ts, actor, action, target, detail |

## State machine
```
waiting -> queued -> running -> waiting_ci -> merging -> merged
                         \          |  ^          \
                          \         v  |           -> needs_review -> merged | stopped
                           \-> fixing --+
any -> failed | stopped
```
- waiting: has unmerged dependencies.
- queued: ready, no free slot (per-agent or total limit).

## Worktree pool
Per repo, a pool of worktrees under the user's app data folder. Acquire: reuse a free clean worktree, reset to the latest default branch, create the task branch; else create one. Release: only when clean and merged or closed. Same behaviour as the owner's current treehouse-based scripts.

## Adapters
Interface:
```ts
interface AgentAdapter {
  id: 'yoru' | 'agy' | 'claude' | 'opencode' | 'codex' | 'kiro' | `acp:${string}`;
  capabilities(model: string): Capabilities;      // mcp, vision, maxContext, ...
  start(run: RunSpec): AgentSession;               // cwd = worktree, prompt, model, policy files
}
interface AgentSession {
  events: AsyncIterable<AgentEvent>;               // message, tool_call, file_write, command, usage, error, done
  stop(): Promise<void>; pause?(): Promise<void>; resume?(): Promise<void>;
}
```
- Prefer ACP where the agent supports it (structured events, permission requests, pause and resume).
- Otherwise headless mode with JSON streaming: `agy -p --output-format stream-json`, `claude -p --output-format stream-json`, `opencode run`.
- Lessons from the current scripts: run models that cannot load an MCP server's tools without that server; give each agent explicit access to worktree and repo folders so background runs are never auto-rejected.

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
