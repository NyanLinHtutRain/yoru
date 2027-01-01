# 02 Engine: tasks (phase 1)

Status: approved by the owner on 2026-12-28 (D21).

Scope: phase 1, everything in `requirements.md`. At the end, a task given on the command line goes to a merged PR, or to `needs-review`, without a human. There is no new UI in this phase except the "engine stopped" banner; the agents grid is spec 03.

Not in this phase:
- YORU Agent and harness profiles (spec 07, phase 1b).
- Codex, Kiro CLI and generic ACP agents ("next" in 02-3).
- Policy files, the policy UI and the kill switch (spec 05, phase 4). Task 7 brings the safe defaults forward.
- Reading `tasks.md` files into engine tasks, the review inbox and sending a PR back (spec 04, phase 3).

How to read this file:
- One top-level task is one branch (`<type>/<short-name>`) and one PR. Conventional Commits, no AI trailers.
- `depends:` lists task numbers that must be merged first. `_Requirements_` points to `requirements.md`, or to another spec where noted.
- Tests come with each task, under `src/vs/yoru/test/node/engine/`. YORU's existing CI job runs them, so no workflow file changes. They use temporary folders, never `~/.yoru`.
- Every task that edits an upstream file adds a row to the register in `docs/DEVELOPMENT.md` in the same PR. Tasks 1, 9 and 22 are expected to; the others should not need to.
- Tasks that change behaviour update the docs in the same PR.
- Merging: every PR of this spec waits for the owner (OQ-28, D21). Tasks 3 (database schema), 7 (permissions) and 18 (merge rules) get `needs-review` even if the owner later lets agents merge the others.

## Decisions used below
The spec left these open. The owner approved them with this file (D21 in `docs/DECISIONS.md`).

| ID | Decision |
|---|---|
| OQ-24 | Engine code lives in `src/vs/yoru/node/engine/`, shared types in `src/vs/yoru/common/engine/`. It imports only `vs/base` and those types, so it can be split out later (D12). Its data lives in an `engine` folder inside YORU's own data folder (`~/.yoru/engine`). |
| OQ-25 | Until spec 05 exists, a fixed built-in rule set applies: the denials of 05-3 and the risk patterns in spec 05's design. |
| OQ-26 | The engine may merge only in repos where the user turned merging on. Everywhere else, a green PR gets `needs-review`. |
| OQ-27 | Named locks and `yoru lock` are in phase 1. Locks declared in a policy file come with spec 05. |
| OQ-28 | Every spec 02 PR waits for the owner until the owner extends D20 to this spec. |
| OQ-29 | The agent commits; the engine rebases, checks, reviews, pushes and opens the PR. This follows 02-5. |

## Coverage
| Requirement | Tasks |
|---|---|
| 02-1 Task and queue | 3, 4, 8, 9 |
| 02-2 Worktrees | 5, 18 |
| 02-3 Agents | 2, 6, 8, 9, 10, 11, 12, 22 |
| 02-4 Routing and limits | 8, 10, 11, 12, 13 |
| 02-5 Before the PR | 14, 15 |
| 02-6 CI loop | 16, 17 |
| 02-7 Merge | 18 |
| 02-8 Summaries and notifications | 17, 20 |
| 02-9 Resilience | 1, 21, 22 |
| Pulled forward from spec 05: 05-2, 05-3, 05-4, 05-5, 05-6 (audit) | 7, 18, 19 |

## Tasks

### Foundation

- [x] 1. Engine process skeleton
  - Branch `feat/engine-skeleton`.
  - `src/vs/yoru/node/engine/engineMain.ts`: a Node process that starts, logs to a rotating file, and stops cleanly on SIGTERM. One engine per data folder: a second start finds the first and exits with a clear message; a leftover pid file from a crash does not block a start.
  - It runs with `ELECTRON_RUN_AS_NODE` from the packaged app, and with plain Node from source.
  - Upstream edits: an entry point in `build/next/index.ts` so the packaged app contains the engine, and a lint rule in `eslint.config.js` that limits its imports (OQ-24).
  - Update the "Repositories" table in `docs/DEVELOPMENT.md`, which still lists a separate `yoru-engine` repo (settled by D12).
  - Verify: tests for start, second start, stop and stale pid; the engine starts from the built `YORU.app`.
  - depends: none
  - _Requirements: 02-9_

- [x] 2. JSON-RPC server and event stream
  - Branch `feat/engine-rpc`.
  - Protocol types in `src/vs/yoru/common/engine/`; server and client over a Unix socket, using `vs/base/common/jsonRpcProtocol.ts` if it fits. The first call exchanges protocol versions, and a mismatch gives a clear error.
  - Clients subscribe to events and can ask for everything after sequence number N, so a reconnecting client misses nothing.
  - Only the current user can reach the socket (folder `0700`, socket `0600`). Keep the path short: macOS allows about 100 characters.
  - Verify: tests for request, error, two clients at once, reconnect and replay, a client that stops reading, and file permissions.
  - depends: 1
  - _Requirements: 02-3_

- [x] 3. SQLite store
  - Branch `feat/engine-store`. Gets `needs-review` (database schema).
  - Use `@vscode/sqlite3`, which upstream already ships, so there is no new dependency. Versioned schema upgrades; the database file is backed up before each upgrade.
  - Tables from `design.md`: repos, tasks, task_deps, runs, events, batches, locks, audit. Add the columns the requirements need and the design lacks: `tasks.tracker_ref` (02-5), `tasks.stop_reason` (02-1), `tasks.head_sha` (02-7), `runs.session_id` (resume), and `audit.task_id` and `audit.run_id` (05-6). Update `design.md` to match.
  - `audit` is append-only.
  - Verify: tests for create, upgrade from each older version, reopening after a killed write, and refusing a database newer than the engine.
  - depends: 1
  - _Requirements: 02-1_

- [x] 4. Task states and dependency graph
  - Branch `feat/engine-state-machine`.
  - Pure logic, no input or output: the ten states of 02-1, the allowed moves from `design.md`, and a reason on every move to stopped or failed. An illegal move throws.
  - Dependencies: which tasks are ready, cycles rejected with the cycle named, and dependents stopped with the reason when a dependency is closed unmerged or ends without a PR.
  - Verify: tests for every allowed move and every refused one; graph tests for chains, diamonds, cycles and failed dependencies.
  - depends: 1
  - _Requirements: 02-1_

### Running tasks

- [x] 5. Worktree pool
  - Branch `feat/engine-worktrees`.
  - Per repo: reuse a clean free worktree or create one, reset it to the latest default branch, and create `<type>/<name>` (add a number if the branch exists). Reference behaviour: the owner's `treehouse`. The pool is separate from treehouse's, so both can run on one Mac.
  - A worktree with uncommitted changes or unmerged commits is never reset, reused or deleted. A squash-merged PR counts as merged, so check the PR state as well as git history.
  - Verify: tests against a local bare remote: reuse, two tasks at once, dirty, unmerged, squash-merged, and a missing folder.
  - depends: 3
  - _Requirements: 02-2_

- [x] 6. Adapter interface, process runner and fake adapter
  - Branch `feat/engine-adapter-api`.
  - The `AgentAdapter` and `AgentSession` interfaces from `design.md`, plus a text-only mode (prompt in, text out, no tools) for reviews and summaries.
  - A process runner: start in the worktree, read streams line by line, stop the whole process tree, and detect a missing or logged-out agent with a message that says what to do.
  - A scriptable fake adapter that writes files, emits events, fails, hangs, or reports an exhausted quota. Every later test uses it.
  - Verify: tests that stop leaves no child process, and that broken output lines do not end a run.
  - depends: 1
  - _Requirements: 02-3_

- [x] 7. Built-in safety rules and audit log
  - Branch `feat/engine-safety-defaults`. Gets `needs-review` (permissions).
  - One `PolicyGate` that every run, push and merge goes through, with the fixed rules of OQ-25. Spec 05 later replaces the rules, not the gate.
  - Per-run permission settings are generated outside the worktree and deleted after the run. An unattended permission request is always answered, never left waiting. An adapter lists the rules its agent cannot enforce, and the user sees that list.
  - Agents never run in a "skip all permissions" mode unless the generated denials are proven to still apply in it.
  - The engine refuses to push to the default branch, to force push, or to push a commit that contains a protected secret file, whatever the agent did.
  - Commands, file writes, permission decisions and merges go to `audit`. Known secret formats are masked before anything is stored.
  - Verify: tests for each 05-3 rule, the push refusals and masking.
  - depends: 3, 6
  - _Requirements: 05-2, 05-3, 05-6; AGENTS.md hard rules 3 and 4_

- [x] 8. Scheduler and run control
  - Branch `feat/engine-scheduler`.
  - The first complete path, with the fake adapter: add a task, wait for its dependencies, take a slot, get a worktree, run, store and stream events, finish.
  - Per-agent and total limits. Defaults are the owner's current ones: agy 2, opencode 3, claude 2, total 4. Waiting for CI uses no slot.
  - Stop, pause, resume and retry. Where an agent cannot pause, pausing stops its process and resuming continues the saved session.
  - When a dependency merges, the waiting task starts from the latest default branch.
  - Verify: tests for limits, dependency order, each control during a run, and two tasks finishing together.
  - depends: 2, 4, 5, 7
  - _Requirements: 02-1, 02-3, 02-4_

- [ ] 9. The `yoru` commands
  - Branch `feat/engine-cli`.
  - The requests for add, list, stop, pause, resume and retry exist since task 8. The ones for show and logs come here.
  - `yoru task add|list|show|logs|stop|pause|resume|retry`, `yoru status` and `yoru engine start|stop`, with `--json`. `task add` takes the repo, prompt, type, name, `--after`, `--batch`, agent, model and tracker id. Commands start the engine if it is not running.
  - `yoru` is already the editor's own command, and its parser has a `--status` option, so a `status` subcommand cannot be added there. Hand these words over at the top of `src/vs/code/node/cli.ts`, before the editor parses them (one upstream edit). `yoru ./task` still opens a file called `task`; document that.
  - Verify: tests for each command; `yoru <file>`, `yoru --status` and `yoru --version` still work in the built app.
  - depends: 8
  - _Requirements: 02-1, 02-3; design "Process"_

- [ ] 10. Antigravity CLI adapter
  - Branch `feat/engine-adapter-agy`.
  - Try `agy acp` first, because the design prefers ACP: check that it gives tool, file and usage events, permission requests and session resume. If it falls short, use `agy -p --output-format stream-json`. Record the choice and why in `design.md`.
  - If ACP works, build its client as shared code for task 11.
  - Give the agent access to the worktree and the repo's git folder, so background runs are not refused. Read the quota from `agy usage --json`.
  - Verify: tests on recorded output with personal data removed; a live run in a throwaway repo where a commit works and `rm -rf`, `git push --force` and reading `.env` are denied.
  - depends: 8
  - _Requirements: 02-3, 02-4, 05-2, 05-3_

- [ ] 11. OpenCode adapter
  - Branch `feat/engine-adapter-opencode`.
  - `opencode acp` through the shared client, or `opencode run --format json` if ACP falls short. Per-run settings through `OPENCODE_CONFIG`.
  - Capabilities per model. Known case: `google/...` models fail when some MCP servers' tools are loaded, so they run without those servers.
  - Spec 07 reuses this adapter for YORU Agent; keep the program path and settings folder as inputs.
  - Verify: as task 10, plus one run with a `google/...` model.
  - depends: 10
  - _Requirements: 02-3, 02-4, 05-2, 05-3_

- [ ] 12. Claude Code adapter
  - Branch `feat/engine-adapter-claude`.
  - `claude -p --output-format stream-json --verbose` with a per-run `--settings` file and session resume. Permission prompts are answered by the engine or denied automatically.
  - Verify: as task 10.
  - depends: 8
  - _Requirements: 02-3, 02-4, 05-2, 05-3_

- [ ] 13. Router
  - Branch `feat/engine-router`.
  - Pick the agent and model from the user's cost order, unless the task names one. Skip candidates that lack a needed capability, are not installed, or have no quota left, and record why each was skipped.
  - When quota runs out, queued work moves to the next candidate. A run cut off by quota keeps its commits and worktree and is queued again. If a named agent is out of quota, the task waits and says so.
  - The cost order and limits live in the engine's settings file and can be read and changed over RPC. The settings screen comes later.
  - Verify: table tests for order, hints, capabilities, limits and running out of quota mid-run.
  - depends: 10, 11, 12
  - _Requirements: 02-4_

### Pipeline to a merged PR

- [ ] 14. Steps before the PR
  - Branch `feat/engine-pre-pr`.
  - They go where `AfterWork` of the scheduler is, which ends every task as stopped since task 8.
  - In this order: rebase on the latest default branch, quick checks, independent review. A rebase conflict or failed check goes back to the same agent; the task fails with a reason if it cannot be fixed.
  - Quick check commands are set per repo. With none set, the agent runs what the repo's `AGENTS.md` asks for, and the PR says the engine did not check it.
  - The review is a text-only run by a different model, given the diff and the repo's rules, without secret files or lockfiles. Reference: `agent-review`. Findings go back to the agent once; what it disagrees with goes into the PR body.
  - If no second model is available, do not skip the review silently: open the PR, say so in it, and mark the task for `needs-review`.
  - A task that ends with no commits stops with a reason and opens no PR.
  - Verify: tests for the order, a conflict, a failed check, findings, no second model, and an empty change.
  - depends: 13
  - _Requirements: 02-5_

- [ ] 15. Open the PR
  - Branch `feat/engine-open-pr`.
  - A small GitHub interface over `gh`, with a fake for tests. Push the branch and open the PR. The body says what changed, why, how it was tested and what the review found, plus the tracker line (`Task: <id>`).
  - If the push worked and the engine died before saving the PR number, the next try finds the open PR and does not make a second one.
  - Before a task starts, check that `gh` is installed and signed in and that the remote is on GitHub (D15).
  - Update `design.md` pipeline step 1, which says the agent opens the PR (OQ-29).
  - Verify: tests for the body, tracker id, repeat after a crash, and `gh` signed out.
  - depends: 14
  - _Requirements: 02-5_

- [ ] 16. CI monitor
  - Branch `feat/engine-ci-monitor`.
  - Poll the checks of the PR's exact head commit, slowing down over time and respecting GitHub's rate limits. No model is called while waiting.
  - Tell apart: passed, failed, still running, never started, and no checks at all. "No checks" is never a pass; it ends in `needs-review`.
  - Store whether the PR is open or closed: `EngineTasks.updateWaiting` counts every PR as open since task 8.
  - Notice when a person merges, closes or pushes to the PR, including while it waits in `needs-review`.
  - Verify: tests with a fake clock for each result, a changed head commit, and lost network; a check that no adapter was called.
  - depends: 15
  - _Requirements: 02-6_

- [ ] 17. CI fix loop
  - Branch `feat/engine-ci-fix`.
  - Collect the failed checks and the end of their logs, then sort the cause: flaky, broken default branch, new security advisory, runner problem, or this branch.
  - Caused by this branch: the same agent fixes it on the same branch, up to N rounds (default 3). Fixes are new commits, never a rebase, because the branch is already pushed.
  - Any other cause: re-run failed jobs once, comment on the PR with the evidence, and start no agent. If it still fails, the task goes to `needs-review`.
  - After N rounds: comment on the PR, mark the task failed, and raise the event that task 20 turns into a notification.
  - Log text is data from outside: mark it as such in the prompt, and mask secrets first.
  - Verify: tests for each cause, success in round 2, and failure after round N.
  - depends: 16
  - _Requirements: 02-6, 02-8_

- [ ] 18. Merge step
  - Branch `feat/engine-merge`. Gets `needs-review` (merge rules).
  - The engine merges, not a model. It merges only if merging is on for the repo (OQ-26), every required check passed on that exact commit, and no risk rule matches. Pass the commit to `gh pr merge --match-head-commit`, so a later push cannot slip in.
  - Risk rules (OQ-25): path patterns and diff keywords for migrations, auth, money, infra and deleted data. This is a working check, not a stub: a stub that lets everything through would break D6. If the check itself fails, the result is `needs-review`.
  - `needs-review` adds the label and a comment with the reasons. No admin override, ever.
  - `PolicyGate.merge` refuses everything since task 7; the rules go there.
  - After a merge or close, return the worktree and start waiting tasks.
  - Verify: tests for each risk area, merging off, a commit pushed after checks passed, a failed merge, and a PR merged by a person.
  - depends: 17
  - _Requirements: 02-2, 02-7, 05-4_

### Around it

- [ ] 19. Named locks
  - Branch `feat/engine-locks`.
  - `yoru lock <name> [<name>...] -- <command>`: one holder at a time, waiting in order, several locks always taken in sorted order, and released when the holder's process is gone. Reference: `agent-lock`.
  - Agents are told about the command in the run prompt. Taking locks automatically from a policy file is spec 05.
  - Verify: tests for waiting, two locks asked for in opposite orders, a killed holder, and passing on the command's exit code.
  - depends: 9
  - _Requirements: 05-5_

- [ ] 20. Batch summaries and notifications
  - Branch `feat/engine-summaries`.
  - When a batch's last task ends, collect the facts first, then ask a cheap model for four sections: done, waiting for you, failed or stopped, open questions. The facts are attached below. If the model fails, the facts alone are the summary.
  - A PR counts as waiting for you only while it is open. Each batch end gives one summary, even if two tasks end together; a retry later updates it.
  - macOS notifications for batch finished, needs review, and failed after N rounds, also with no window open. `yoru summary <batch>` prints one.
  - Verify: tests for each section, a merged PR that still has the label, model failure, and two tasks ending together.
  - depends: 9, 18
  - _Requirements: 02-8_

- [ ] 21. Crash and restart recovery
  - Branch `feat/engine-recovery`.
  - On start: mark interrupted runs as stopped, end leftover agent processes (checking they are really ours, because process ids get reused), free their locks and slots, and offer resume. Nothing resumes by itself. Then delete the settings folders in `runs/` that a crash left behind, not earlier: an agent that still runs may need its own.
  - Tasks waiting for CI or review carry on, since no agent was running. Each pipeline step can be repeated safely.
  - Verify: tests that kill the engine at every step, restart it, and find no lost commit, second PR or second merge.
  - depends: 18
  - _Requirements: 02-9_

- [ ] 22. Connect the app to the engine
  - Branch `feat/engine-app-connection`.
  - `src/vs/yoru/electron-main/`: on launch, connect to a running engine or start one. The engine is a separate process, so it keeps working when windows close or the app quits; with no work left and no client, it exits by itself.
  - Start it with the user's shell environment (`getResolvedShellEnv`). An app opened from Finder does not have the terminal's `PATH`, so `agy`, `gh` and others would not be found.
  - If the engine stops, show a banner and restart it. After repeated crashes, stop trying and offer the log. After an app update, an older engine finishes its running work before it is replaced.
  - Windows reach the engine through the main process, with a typed `IYoruEngineService` that spec 03 will use. Expected upstream edits: one hook in `src/vs/code/electron-main/app.ts` and one import in `src/vs/workbench/workbench.desktop.main.ts`.
  - Extend the smoke test: the engine answers after launch, and still does after the last window closes.
  - Verify: tests for restart and giving up; the smoke test; a launch from Finder finds the agents.
  - depends: 9, 21
  - _Requirements: 02-9, 02-3; spec 01 design "Engine process"_

- [ ] 23. End-to-end test with fakes
  - Branch `test/engine-e2e`.
  - A real engine process with a throwaway repo, a bare remote, fake agents, fake GitHub and fake CI, driven through the `yoru` commands.
  - One batch covers: a dependency chain, a full slot, a CI failure fixed in round 2, a flaky check, a risky change, a task that fails after N rounds, an engine restart in the middle, and the summary.
  - Verify: passes in CI in under two minutes, ten times in a row; fails when the merge check is broken on purpose.
  - depends: 13, 19, 20, 21
  - _Requirements: 02-1 to 02-9_

- [ ] 24. Live run on GitHub
  - Branch `docs/engine-live-run`.
  - Needs the owner: a private sandbox GitHub repo with a small CI workflow, and an OK to use agent quota.
  - Run a small batch with each real adapter: one safe change that merges, one risky change that stops at `needs-review`, and one CI failure that gets fixed. Close every window during the run.
  - Record the steps, times, quota used and problems in `docs/DEVELOPMENT.md` as the check to repeat for every release. Compare with the owner's scripts and list anything they still do better.
  - Verify: every PR ended in the expected state, and the audit log explains each decision.
  - depends: 22, 23
  - _Requirements: 02-1 to 02-9_

## Order and parallel work
- After task 1: tasks 2, 3, 4 and 6 can run side by side. Then 5 and 7, then 8.
- After task 8: tasks 9, 10 and 12 can run side by side; 11 follows 10, and 19 follows 9.
- Tasks 13 to 18 run one after another, because each extends the same pipeline.
- After task 18: tasks 20 and 21 can run side by side, then 22 and 23, then 24.
- Useful stopping points: after task 9, tasks run with the fake agent; after 13, with real agents; after 15, they open PRs; after 18, they merge.
