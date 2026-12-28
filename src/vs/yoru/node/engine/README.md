# `src/vs/yoru/node/engine/`

The YORU engine (spec 02): one long-lived process per user that runs agent tasks. It does not depend on any window. So far it starts, logs, and stops; it does no work yet.

## Import rule

The engine imports only `vs/base` and its own shared types in `src/vs/yoru/common/engine/`, so it can be split out of this repo later (D12, D21). `local/code-import-patterns` in `eslint.config.js` enforces this. It must not import `vs/platform`.

## Files

| File | Purpose |
| --- | --- |
| `engineMain.ts` | Entry point: arguments, signals, exit codes |
| `engineProcess.ts` | Start and stop of one engine, and `engine.json` |
| `engineLock.ts` | At most one engine per data folder |
| `engineLog.ts` | Rotating log file |
| `enginePaths.ts` | Where the engine keeps its files |

## Data folder

`~/.yoru/engine`, or `~/.yoru-dev/engine` when `VSCODE_DEV` is set. `--data-dir <absolute path>` picks another one.

| File | Content |
| --- | --- |
| `engine.lock` | Held locked while the engine runs. The operating system drops the lock when the process ends, even after a crash. Never delete it while an engine runs. |
| `engine.json` | Pid and start time of the running engine, for messages only |
| `logs/engine.log` | Current log. `engine.1.log` to `engine.4.log` are older; each is at most 5 MB. |

## Exit codes

0 stopped cleanly, 1 failed, 2 wrong arguments, 3 another engine already uses the data folder. SIGTERM, SIGINT and SIGHUP stop the engine cleanly.

See "Run the engine" in `docs/DEVELOPMENT.md` for the commands.
