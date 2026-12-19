# Product: feature list

Grouped by area. Each area has its own spec in `.kiro/specs/`. "v1" marks what the first sellable version needs.

## A. Base IDE (spec 01)
- Everything Code-OSS provides: editor, Explorer, search, Source Control, terminal, debugger, settings, keybindings, multiple windows, remote development, language features. (v1)
- Extensions from Open VSX. (v1)
- YORU branding and the mahogany themes, YORU Dark and YORU Light. (v1)
- Auto-update, signed builds. (v1, macOS)

## B. Spec engine (spec 04)
- Specs view: create feature, bugfix and quick specs from chat or a button. (v1)
- AI drafts requirements (EARS), then design, then tasks; the user approves each phase. (v1)
- `tasks.md` with dependencies and an optional agent hint per task. (v1)
- Requirement analysis: gaps, conflicts, and requirement-to-task-to-test traceability.
- Property-based test tasks from acceptance criteria.
- Live task status; parent tasks complete with their required sub-tasks. (v1)

## C. Orchestrator (spec 04)
- Orchestrator chat in the right panel. (v1)
- Queue from task dependencies, with states: waiting, queued, running, waiting for CI, fixing, needs review, merged, failed, stopped. (v1)
- Batches with a summary when the last task finishes: done, waiting for you, failed, open questions. (v1)
- Stop, pause, resume, retry, cancel, take over. (v1)
- Single-agent mode: chat with one agent in the current workspace, like a normal agentic IDE. (v1)

## D. Agents grid (spec 03)
- Layout by running agents: 1 full, 2 side by side, 3 as two on top and one below, 4 as 2x2. (v1)
- At most four per window; the fifth opens a new window with the same rules. (v1)
- Each cell is a mini IDE: header, file tree, changed files, Monaco editor and diff, activity stream, actions. (v1)
- Focus a cell to full size and back. (v1)

## E. Agents and routing (spec 02)
- Adapters: Antigravity CLI, Claude Code, OpenCode (any provider), Codex, Kiro CLI, any ACP agent. (v1: first three)
- Cost-aware routing with per-task overrides. (v1)
- Capability rules, for example MCP-dependent tasks avoid models that cannot load MCP tools. (v1)
- Per-agent and total concurrency limits. (v1)
- Quota and spend tracking per key, task and batch.

## F. Unattended pipeline (spec 02)
- Worktree pool, one branch per task. (v1)
- Before PR: rebase, quick checks, independent review by another model, PR with a standard body. (v1)
- After PR: token-free CI wait, failures back to the same agent up to N rounds, detection of failures not caused by the branch. (v1)
- Risk-aware merge rules and a `needs-review` label. (v1)
- Tracker links in PR bodies (for example `Task: AVSS-123`).
- Review inbox: every PR waiting for a human, why, its diff, approve and merge or send back. (v1)

## G. Guardrails (spec 05)
- One policy per user, repo and org: agents, models, deny rules, merge rules, protected secrets. (v1)
- Generated per-agent permission files from the policy. (v1)
- Locks for shared local resources (ports, dev databases, reset scripts). (v1)
- Audit log. (v1)
- Kill switch: stop every agent. (v1)

## H. Knowledge
- Global and per-repo AGENTS.md with a lessons-learned section. (v1)
- Skills that load on demand, MCP servers, hooks.

## H2. Built-in harness (docs/HARNESS.md, future spec 07)
- YORU Agent: bundled OpenCode, runs with no external agent installed. (v1)
- Harness profiles: system prompt, guardrails, memory, tool guidance, subagents, skills, scripts, plugins. (v1)
- Same profile generates configuration for external harnesses where they support it.
- Learning loop: evidence-backed profile edits, approved by the user. (v1)

## I. YORU credits (spec 06)
- Account and sign-in. 
- Per agent: own login or keys, or YORU credits.
- YORU gateway: metering, limits, cut-off at zero.
- Billing: prepaid packs and a monthly plan, through Stripe.
- Caps per task and per day, loop detection, alerts.

## J. Notifications
- Desktop notifications; optional Telegram or Slack for needs-review, failed after N rounds, and batch finished. (v1: desktop)
