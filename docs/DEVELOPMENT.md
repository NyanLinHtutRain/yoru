# Development

Build stage, starting with phase 0. Commands are added here as the code that needs them lands.

## Repositories (planned)
| Repo | What |
|---|---|
| `yoru` (this repo) | Docs and specs now; later the fork itself |
| `yoru-engine` | The local engine service (may live in the fork as a package instead; see OPEN-QUESTIONS) |
| `yoru-cloud` | Accounts, billing, model gateway (phase 5) |

## Fork strategy
- Base: Code-OSS (`microsoft/vscode`, MIT). Pin a release, then merge each new upstream release on a fixed rhythm (monthly).
- YORU code lives in `src/vs/yoru/` and `extensions/yoru-*`. Upstream files are touched only where a hook is unavoidable, and every such edit is listed in a table here, so merges stay predictable.
- Product configuration (`product.json`): name, icons, Open VSX as the extension gallery, telemetry off by default.
- Reference: the open-source Void editor, a Code-OSS fork, for build setup and product configuration (study only, under its license).

## Building YORU with agents
YORU is built with the workflow it productises:
- specs first, approved by the owner, phase by phase;
- one task per worktree and branch, started through the orchestration scripts;
- quick local checks, an independent review, PR, CI, and the merge rules from the global AGENTS.md.

## Platforms
macOS (Apple Silicon) first. Windows and Linux after the beta.

## Phases
| Phase | Scope | Spec |
|---|---|---|
| 0 | Fork, rename, theme, build and upstream-merge rehearsal | 01 |
| 1 | Engine: queue, worktrees, adapters, CI loop, merge rules, locks, limits, summaries | 02 |
| 1b | YORU Agent: bundled OpenCode, harness profiles, `yoru` adapter (right after the engine) | 07 |
| 2 | Agents grid and Agent workspace pane | 03 |
| 3 | Specs and orchestrator, review inbox | 04 |
| 4 | Guardrails and policy UI, audit log, kill switch | 05 |
| 5 | YORU credits: accounts, gateway, billing | 06 |
| 5b | Harness learning loop (v1) | 07 |
| 6 | Release: Windows and Linux, auto-update, signing, docs, beta | 01 |

## Upstream edits register
| Upstream file | Why | Phase |
|---|---|---|
| (none yet) | | |
