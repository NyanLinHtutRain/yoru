# Context

## The problem
AI coding agents can now write most of a change on their own. The bottleneck has moved to the human: starting tasks one by one, watching them, waiting for CI, fixing what CI finds, deciding what is safe to merge, and keeping several agents from colliding. Cost is the second problem: one paid agent for everything is expensive, while free quotas and cheap models sit unused.

## Where YORU comes from
YORU grows out of a working, script-based workflow built for the owner's own projects (December 2026):
- tasks started with one command, each in its own git worktree and tmux session;
- several agents (Antigravity CLI, OpenCode with Google and OpenRouter keys, Claude Code, Kiro CLI), routed by cost;
- a CI loop that waits without spending tokens and hands failures back to the same agent;
- merge rules that auto-merge low-risk changes and label risky ones `needs-review`;
- shared rules (AGENTS.md), deny lists for every agent, locks for shared local services, per-agent and total limits;
- batch summaries with open questions.

In real use it shipped many PRs a day unattended. Its weak point is visibility: progress is seen in terminal logs, not as file changes in an IDE. YORU turns the workflow into an IDE.

## Who it is for
1. **Solo developers and small teams** who run several coding agents and want them to finish work safely while they are away.
2. **Agencies** shipping for many clients, who need guardrails and cost control.
3. Later: **companies** that want a standard, auditable way to use coding agents.

## The market (December 2026)
More than 20 tools run coding agents in parallel in git worktrees: Conductor, T3 Code, Paradev, Emdash, Orca, Nimbalyst, Claude Squad, and open-source orchestrators that fix CI and auto-merge. VS Code, Cursor and JetBrains are adding agent windows. Vibe Kanban, the most popular open-source tool, lost its company in April 2026 because almost all users were free.

What YORU combines that others rarely do together:
- Kiro-style specs turned into a dependency queue,
- cost-aware routing across free and cheap quotas,
- unattended completion with risk-aware merge rules and summaries,
- one set of guardrails shared by every agent,
- several agent mini IDEs visible at once in one window,
- and a full IDE around it.

## Product boundaries
In scope:
- Everything a normal Code-OSS IDE does.
- A spec-driven single-agent experience, like an agentic IDE.
- The orchestrator, agents grid, unattended pipeline, guardrails, and YORU credits.

Out of scope for version 1:
- Building our own model.
- Hosted cloud runners (agents run on the user's machine).
- Git hosts other than GitHub (GitLab and others later).
- Windows and Linux builds (macOS first).

## Principles
1. **Unattended by default, never unsafe.** Anything risky stops for a human.
2. **Cheapest capable agent first.**
3. **One rule set, every agent.**
4. **Visible**: every agent's changes can be seen live.
5. **Open to any agent**: ACP and CLI adapters, no lock-in.
