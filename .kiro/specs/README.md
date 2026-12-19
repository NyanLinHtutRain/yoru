# Specs

One spec per area. Each has `requirements.md` (user stories and EARS acceptance criteria) and `design.md` (how). `tasks.md` is written for one spec at a time, when its phase starts, and the owner approves it before any task begins.

| # | Spec | Phase | Depends on |
|---|---|---|---|
| 01 | [platform-fork](01-platform-fork/) | 0, 6 | none |
| 02 | [engine](02-engine/) | 1 | 01 (IPC host) |
| 03 | [agents-grid](03-agents-grid/) | 2 | 01, 02 |
| 04 | [specs-orchestrator](04-specs-orchestrator/) | 3 | 02, 03 |
| 05 | [guardrails](05-guardrails/) | 4 | 02 |
| 06 | [credits](06-credits/) | 5 | 02, 05 |
| 07 | [built-in-harness](07-built-in-harness/) | 1 (loop: after 5) | 02, 05 |

Build order: 01, 02, then 07 (right after the engine), then 03 and 05 in parallel, then 04, then 06. 07's learning loop is built after 06. See OQ-15 for 07's need of 05's policy core.

Requirement IDs are `<spec>-<n>`, for example `03-4`. Acceptance criteria use EARS:
- Ubiquitous: THE SYSTEM SHALL ...
- Event: WHEN ..., THE SYSTEM SHALL ...
- State: WHILE ..., THE SYSTEM SHALL ...
- Unwanted: IF ..., THEN THE SYSTEM SHALL ...
- Option: WHERE ..., THE SYSTEM SHALL ...
