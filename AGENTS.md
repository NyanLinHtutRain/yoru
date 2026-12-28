# AGENTS.md

Rules for every AI agent and person working on YORU. Read this file fully, then the docs it points to.

## Read first
1. This file.
2. [docs/CONTEXT.md](docs/CONTEXT.md) for what YORU is and is not.
3. The spec you are working on, in `.kiro/specs/<NN-name>/`: `requirements.md` is what to build, `design.md` is how.
4. [docs/DECISIONS.md](docs/DECISIONS.md) before reopening anything that looks open.

Each fact lives in one place:
| Topic | Owner |
|---|---|
| Why, who for, boundaries | `docs/CONTEXT.md` |
| Feature list | `docs/PRODUCT.md` |
| System shape | `docs/ARCHITECTURE.md` |
| Built-in harness | `docs/HARNESS.md` |
| Colors and layout | `docs/DESIGN-SYSTEM.md` |
| How to build and work | `docs/DEVELOPMENT.md` |
| Settled choices | `docs/DECISIONS.md` |
| Unanswered questions | `docs/OPEN-QUESTIONS.md` |
| Behaviour of one area | its spec in `.kiro/specs/` |

## Project status
Specs 01 to 07 approved for building. Build phase by phase, in the order in .kiro/specs/README.md.

## Hard rules
1. **No code copied from Kiro, Cursor or any closed-source product.** Learn from public docs and behaviour, write the idea in our own words, then build from our notes. Open-source code (Code-OSS MIT, Void, others) may be used under its license, with attribution.
2. **YORU code lives in its own folders** inside the fork (`src/vs/yoru/` and `extensions/yoru-*`), so upstream Code-OSS merges stay small. Edits to upstream files are minimal and listed in `docs/DEVELOPMENT.md`.
3. **Safety is a feature.** No agent action bypasses the policy engine. Every command, file change, merge and credit spend is written to the audit log.
4. **Secrets never reach a model or a log.** `.env` files, keys and tokens are read only by the engine's secret store.
5. **Theme**: YORU's own chrome is mahogany; syntax, diff, git and diagnostic colors stay standard VS Code. See `docs/DESIGN-SYSTEM.md`.
6. **Do not invent requirements.** If a spec does not answer something, add it to `docs/OPEN-QUESTIONS.md` and ask.
7. **Docs change with behaviour, in the same PR.**

## Workflow
- One task, one branch, one PR. Branch `<type>/<short-name>`. Conventional Commits. No AI co-author trailers.
- Specs come first: requirements, then design, then tasks, each approved by the owner before the next.
- **Merging (owner-approved 2026-12-20, D20).** This approval does not cover spec 02: its PRs wait for the owner (D21). Otherwise, an agent may squash-merge its own PR once the required check `checks` has passed on the PR's head commit. The owner has already given this approval, so it counts as "told to merge". The agent must not merge, and must add the `needs-review` label and stop, when the PR: changes CI configuration (`.github/workflows/`) or repository settings; changes what the app sends over the network (telemetry, update, gallery or service URLs); imports or merges upstream Code-OSS history (it needs a merge commit, not a squash); or touches migrations, auth or permissions, payments or money, deploy or infra config, or deletes data.

## Lessons learned
Add one line here each time the owner corrects an agent, so the next session doesn't repeat the mistake.
