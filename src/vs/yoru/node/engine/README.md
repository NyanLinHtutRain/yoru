# `src/vs/yoru/node/engine/`

The YORU engine (spec 02): one long-lived process per user that runs agent tasks. It does not depend on any window. So far it starts, logs, opens its database, accepts clients, and stops; it runs no tasks yet.

## Import rule

The engine imports only `vs/base` and its own shared types in `src/vs/yoru/common/engine/`, so it can be split out of this repo later (D12, D21). `local/code-import-patterns` in `eslint.config.js` enforces this. It must not import `vs/platform`.

## Files

| File | Purpose |
| --- | --- |
| `engineMain.ts` | Entry point: arguments, signals, exit codes |
| `engineProcess.ts` | Start and stop of one engine, and `engine.json` |
| `engineServer.ts` | Accepts clients on the socket and answers them |
| `engineClient.ts` | The client for the app and the `yoru` commands |
| `engineConnection.ts` | JSON-RPC messages over a socket, used by both sides |
| `engineEvents.ts` | The latest events, from which every client reads |
| `engineStore.ts` | Opens the database; creates, backs up and upgrades it |
| `engineSchema.ts` | The tables, as a list of upgrade steps |
| `engineDatabase.ts` | SQLite with promises and transactions |
| `engineTaskMoves.ts` | Which state a task can go to from which |
| `engineTaskGraph.ts` | Which waiting tasks can start, and which never will |
| `engineWorktrees.ts` | The pool of git worktrees that tasks work in |
| `engineGit.ts` | Runs git |
| `engineAdapter.ts` | What an adapter for an agent has to provide |
| `engineAgentProcess.ts` | Runs an agent that prints its events line by line |
| `engineProcessTree.ts` | Finds and ends every process that an agent started |
| `engineLock.ts` | At most one engine per data folder |
| `engineLog.ts` | Rotating log file |
| `enginePaths.ts` | Where the engine keeps its files |

## Data folder

`~/.yoru/engine`, or `~/.yoru-dev/engine` when `VSCODE_DEV` is set. `--data-dir <absolute path>` picks another one.

| File | Content |
| --- | --- |
| `engine.lock` | Held locked while the engine runs. The operating system drops the lock when the process ends, even after a crash. Never delete it while an engine runs. |
| `engine.json` | Pid and start time of the running engine, for messages only |
| `engine.db` | Tasks, runs, events and the audit log. While the engine runs, and after a crash, the latest changes are in `engine.db-wal`, so copy the files together. |
| `engine.db.v<N>.backup` | The database as it was before the upgrade from version N |
| `worktrees/<repo id>/<number>/<repo name>` | The worktrees of the tasks. Git lists them too: `git worktree list` in the repo. |
| `engine.sock` | Where clients connect. Only this user can. |
| `logs/engine.log` | Current log. `engine.1.log` to `engine.4.log` are older; each is at most 5 MB. |

## Talking to the engine

JSON-RPC 2.0, one JSON message per line, over `engine.sock`. The types of all requests and events are in [`engineProtocol.ts`](../../common/engine/engineProtocol.ts).

- The first request is `engine.hello` with the protocol version. A different version is refused with an error that says so.
- `events.subscribe` sends events numbered 1, 2, 3 and so on. A client that lost its connection passes the last event it saw and gets everything after it.
- The engine keeps the latest 32 MB of events in memory. If a client asks for older ones, or for events of an earlier engine, it gets the error `EventsUnavailable` and must read the current state again. There is never a silent gap.
- A client that stops reading does not slow down the engine or other clients. Once events it still needs are dropped, it is disconnected.

To add a request or an event, add its type to `engineProtocol.ts` and handle it in `engineServer.ts`. Increase `ENGINE_PROTOCOL_VERSION` when an older client or engine would misunderstand the change.

## Database

The tables and what they are for are in `design.md` of spec 02. Code that needs them keeps its SQL next to it; `EngineDatabase` has `run`, `get`, `all` and `transaction`.

- To change the tables, add a step to the end of `engineSchema.ts` and update `design.md`. Never change a step that has been merged. The tests upgrade from every older version and compare the result with a new database.
- An upgrade happens completely or not at all. If it fails, the engine does not start and the database is as it was.
- Inside `transaction(...)`, use the object you are given, not the database. Everyone else waits until the transaction ends.
- To go back to an older YORU after an upgrade: stop the engine, move `engine.db` away together with `engine.db-wal` and `engine.db-shm` if they exist, and rename the backup of the older version to `engine.db`. Whatever happened after the upgrade is then missing.

## Task states

The states are in [`engineTask.ts`](../../common/engine/engineTask.ts). `design.md` of spec 02 has the drawing of the moves between them.

- Call `assertTaskMove` before storing a new state. It throws on a move that is not in the drawing, and on `failed` or `stopped` without a reason.
- `TaskGraph` refuses tasks that depend on each other in a circle and names them. `ready()` gives the waiting tasks that can start. `blocked()` gives the ones to stop, each with the reason.
- Neither reads or writes anything. The caller loads the tasks and stores the result.

## Worktrees

`WorktreePool.acquire` gives a task its own worktree on a new branch from the latest default branch of `origin`. `release` puts it back into the pool.

- `tasks.worktree` says which task has which worktree. A worktree that no task has is free.
- `release` refuses while there are uncommitted changes, or commits that are neither on the default branch nor in a pull request that was merged or closed. The task then keeps its worktree, and the caller gets the reason.
- After a squash merge git cannot tell that the commits were merged, so the caller passes the last commit of the pull request.
- The repo's git hooks do not run when the engine runs git: an agent could have written them.
- The pool never deletes a worktree, a branch or a file. To remove a worktree by hand, use `git worktree remove` in the repo.

## Agents

Each agent program has an adapter (`IAgentAdapter`). Its `start` never throws: everything that happens is in the session's `events`, and the last one is always `done`. The events are in [`engineAgent.ts`](../../common/engine/engineAgent.ts).

- For an agent that prints its events line by line, an adapter is its arguments and a function that turns one line into events. `startAgentProcess` does the rest. For JSON lines, use `parseJsonObject`.
- Give the prompt as `input`, not in `args`: other users of the computer can see arguments.
- The agent gets the engine's environment, without the variables that belong to the engine's own process or that point git at another repository.
- `stop` asks the agent and everything it started to end, and kills what still runs after 5 seconds. The same happens when the agent ends by itself and leaves something running.
- One kind of process can escape on macOS: a program of the system itself, such as `/bin/bash`, that was started in the background by a shell that has ended, and that works outside the worktree.
- `readAnswer` reads the text of a `text` run. No answer is an error, never an empty text.
- `events` can contain secrets that the agent printed. Mask them before you store or log anything (task 7).

Tests use `FakeAdapter` in `src/vs/yoru/test/node/engine/fakeAdapter.ts`: a real process that writes files, runs commands, prints, fails, hangs or runs out of quota, as its script says.

## Exit codes

0 stopped cleanly, 1 failed, 2 wrong arguments, 3 another engine already uses the data folder. SIGTERM, SIGINT and SIGHUP stop the engine cleanly.

See "Run the engine" in `docs/DEVELOPMENT.md` for the commands.
