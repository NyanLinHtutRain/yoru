# YORU

YORU is a spec-driven agentic IDE built on Code-OSS. It does everything a normal IDE does, and it runs AI coding agents safely without a human in the loop: from a spec, through parallel agents, CI and review, to a merged pull request.

YORU is fully open source under the MIT license. The code and docs written for YORU are covered by [LICENSE-YORU.txt](LICENSE-YORU.txt). The Code-OSS code they build on keeps its own MIT license in [LICENSE.txt](LICENSE.txt) and its notices in `ThirdPartyNotices.txt`.

Status: specs 01 to 07 are approved for building. Phase 0 (the platform fork) comes first.

## What makes YORU different
- **Spec-driven**: features start as specs (requirements, design, tasks), in the style of Kiro's methodology, and tasks become a queue with dependencies.
- **Orchestrator first**: the orchestrator hands each task to the best and cheapest connected agent, and carries it through CI to a merge.
- **Agents grid**: up to four agents per window, each in its own mini IDE (file tree, changed files, live diff, activity). A fifth opens a new window.
- **Unattended and safe**: CI fix loop, risk-aware merge rules, shared guardrails, locks, limits, and batch summaries with open questions.
- **Works on its own**: YORU Agent, a built-in harness based on OpenCode, runs tasks with no other agent installed.
- **Bring your own, or use YORU credits**: connect your own agent logins and API keys, or buy YORU credits.

## Documents
| Document | What it holds |
|---|---|
| [AGENTS.md](AGENTS.md) | Rules for every agent and person working in this repo |
| [docs/CONTEXT.md](docs/CONTEXT.md) | Why YORU exists, who it is for, the market, and the product boundaries |
| [docs/PRODUCT.md](docs/PRODUCT.md) | The full feature list |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | The system at a glance: fork, engine, cloud |
| [docs/HARNESS.md](docs/HARNESS.md) | The built-in harness, YORU Agent |
| [docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md) | Theme (mahogany), layout rules, what keeps standard VS Code colors |
| [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) | How the project will be built and worked on |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Settled decisions and their reasons |
| [docs/OPEN-QUESTIONS.md](docs/OPEN-QUESTIONS.md) | Questions the owner still has to decide |
| [docs/GLOSSARY.md](docs/GLOSSARY.md) | Terms used across the docs |
| [.kiro/specs/](.kiro/specs/README.md) | One spec per area: requirements, design, and tasks once its phase starts |
