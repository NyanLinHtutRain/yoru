# Architecture

YORU has three parts. Details of each live in the specs' `design.md`.

```
YORU desktop app (Code-OSS fork, Electron)
├─ Upstream Code-OSS workbench (unchanged where possible)
└─ YORU workbench parts  (src/vs/yoru/)
    ├─ Specs view and spec editor                      spec 04
    ├─ Orchestrator chat (auxiliary bar)               spec 04
    ├─ Agents grid layout + Agent workspace pane        spec 03
    ├─ Review inbox, Queue view, Cost view             specs 02, 04
    └─ Settings: agents, keys, policy, credits         specs 02, 05, 06
            │  local IPC (JSON-RPC over a socket)
            ▼
YORU engine (local service, TypeScript on Node, started by the app)
    ├─ Task store and dependency graph (SQLite)
    ├─ Worktree pool
    ├─ Agent adapters: yoru (built-in YORU Agent), ACP, agy, claude, opencode, codex, kiro-cli
    ├─ YORU Agent: bundled OpenCode + harness profiles   (docs/HARNESS.md)
    ├─ Router: cost order, capabilities, limits
    ├─ Pipeline: review, PR, CI monitor, fix loop, merge policy
    ├─ Policy engine, lock manager, audit log
    ├─ Summaries and notifications
    └─ Secret store (OS keychain)
            │  HTTPS, only when YORU credits are used
            ▼
YORU cloud
    ├─ Accounts and auth
    ├─ Billing (Stripe)
    └─ Model gateway: routes to providers with YORU's keys, meters usage, enforces limits
```

## Why this split
- **The engine is separate from the UI** so tasks keep running when a window closes, and so the engine can later run headless on a server.
- **The fork only draws and controls**; all agent work happens in the engine, behind the policy engine.
- **The cloud is optional**: bring-your-own users never need it.

## Data that lives where
| Data | Where |
|---|---|
| Specs | In the user's repo, `.kiro/specs/` (compatible with Kiro's layout) |
| Tasks, runs, audit log | Engine SQLite database in the user's app data folder |
| Policy | User file, plus `.yoru/policy` in a repo, plus org policy (later) |
| Keys and logins | OS keychain via the engine's secret store |
| Credits, invoices | YORU cloud |

## Starting point
The owner's existing scripts (`agent-task`, `agent-run`, `agent-status`, `agent-review`, `agent-lock`, `agent-summary`, `agent-watch`) are the reference behaviour for the engine's first version.
