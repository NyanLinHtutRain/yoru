# Decisions

Settled by the owner. Read before reopening a question.

## D1: Build on a Code-OSS fork (2026-12-15)
YORU is a fork of Code-OSS, not an extension and not a new app. Users get every IDE feature for free, and the fork can change the workbench layout, which extensions cannot (they are sandboxed). Cost: monthly upstream merges, kept small by rule 2 in AGENTS.md.

## D2: No reverse engineering of Kiro (2026-12-15)
Kiro is closed source. YORU learns from Kiro's public documentation and from using it, and implements its own version. Spec files stay compatible with Kiro's folder layout (`.kiro/specs/<name>/requirements.md`, `design.md`, `tasks.md`) so users can move between the two.

## D3: Agents grid layout rule (2026-12-15)
Running agents in a window decide the layout: 1 full, 2 side by side, 3 as two on top and one below, 4 as 2x2. A window holds at most four. The fifth opens a new window with the same rules.

## D4: Mahogany chrome, standard code colors (2026-12-15)
YORU's own UI is mahogany. Syntax, diff, git and diagnostic colors stay standard VS Code.

## D5: Two ways to pay for models (2026-12-15)
Each agent uses either the user's own login or keys (free to YORU), or YORU credits through the YORU gateway (YORU's revenue). Free quotas and personal subscriptions are never resold; credits cover paid API usage only.

## D6: Unattended, with risk-aware merging (2026-12-15)
Tasks go from spec to merged PR without a human, except when a change touches database migrations, auth or permissions, payments or money, deploy or infra config, or deletes data. Those are labelled `needs-review` and wait.

## D8: A built-in harness (2026-12-18, approved 2026-12-19)
YORU gets its own harness, YORU Agent, based on bundled OpenCode, with harness profiles modelled on the eight harness parts named by Harness² (google-research/harness2, used as a reference only). Approved as spec 07. See docs/HARNESS.md.

## D7: Engine separate from the UI (2026-12-15)
Agent work runs in a local engine service, so tasks survive closed windows and the engine can later run headless.

## D9: Specs 01 to 07 approved for building (2026-12-19)
The owner moved the project from planning to building. Work goes phase by phase in the order in `.kiro/specs/README.md`. `tasks.md` is written one spec at a time and approved before any task starts. Phase 0 (spec 01) is first.

## D10: YORU is fully open source (2026-12-19, OQ-08)
All of YORU is open source. The license is MIT (D18). Open-source code under compatible licenses (Void, OpenCode, Harness²) may be used with its notices kept.

## D11: Placeholder logo now (2026-12-19, OQ-02)
YORU uses a generated placeholder icon until a logo exists. The palette stays at the proposed tokens in `docs/DESIGN-SYSTEM.md` until a designer finalises it.

## D12: Engine lives in the fork repo (2026-12-19, OQ-03)
The owner left this to the agent: do what other open-source Code-OSS forks do. The engine is a package inside the fork repo, started by the app, and written so it can later be split into its own repo and run headless.

## D13: Freed cells refill first (2026-12-19, OQ-06)
A new agent goes to the first window with a free cell. A new window opens only when every existing window has four agents.

## D14: One orchestrator chat for all windows (2026-12-19, OQ-07)
There is one orchestrator conversation. Every window shows the same chat, including windows opened for the fifth agent and later.

## D15: GitHub only in v1 (2026-12-19, OQ-09)
Other git hosts come after v1.

## D16: Harness learning loop is in v1 (2026-12-19, OQ-13)
The learning loop ships in v1. It is built after phase 5 and still applies no edit without the owner's approval.

## D17: Repository (2026-12-19, OQ-16)
The fork lives in this repo, `NyanLinHtutRain/yoru` on GitHub, private until the MIT license landed (D18); the owner then makes it public. Agents merge here only when the owner says so. The first commit goes straight to `main`, as the one exception to the no-commits-on-main rule, because a PR needs a base branch.

## D18: MIT license, copyright Nyan Lin Htut Rain (2026-12-20, OQ-21)
YORU's own code and docs are MIT, copyright (c) 2026 Nyan Lin Htut Rain, in `LICENSE-YORU.txt`, covering the engine and cloud code too. Upstream's `LICENSE.txt` (Microsoft, MIT) stays untouched. The repo goes public after this lands. During development the docs may stay public; the owner may trim some before announcing YORU, knowing git history keeps what was committed. Commits use `acidr37@gmail.com`.

## D19: Open questions the owner left to the agent (2026-12-20)
The owner approved the documented defaults for these, so they are decided:
- **OQ-15:** spec 07 uses only spec 05's policy merge and OpenCode translation, pulled forward into phase 1b. The rest of spec 05 stays in phase 4.
- **OQ-17:** bundle id `com.yoru.ide`, URL protocol `yoru`, issues at `https://github.com/NyanLinHtutRain/yoru/issues`.
- **OQ-18:** pin Code-OSS 1.150.0, then rehearse the upstream merge with 1.151.0 (spec 01 task 19). YORU ends phase 0 on 1.151.0.
- **OQ-19:** remove `defaultChatAgent` (the built-in Copilot Chat) from `product.json`, because YORU has its own chat (spec 04).
- **OQ-20:** PRs that import or merge upstream history use a merge commit; every other PR is squashed.

## D20: Merge rights for spec 01 (2026-12-20)
The owner allows the agent to merge spec 01 PRs when the required check passes. The owner reviews PRs for CI configuration (tasks 4 and 18) and for network behaviour (task 7) before they merge. Work runs in waves: tasks 5 to 11 and 12 to 15 go to `agy` through `agent-task`; tasks 4 and 16 to 19 are done by the orchestrating agent. The agent reports at the end of each wave, or at once on a failure.

## D21: Spec 02 task list approved, with its defaults (2026-12-28)
The owner approved `.kiro/specs/02-engine/tasks.md` (24 tasks) and these defaults:
- **OQ-24:** the engine's code lives in `src/vs/yoru/node/engine/`, with shared types in `src/vs/yoru/common/engine/`. It imports only `vs/base` and those types, so it can be split out later (D12). Its data lives in `~/.yoru/engine`.
- **OQ-25:** until spec 05 exists, a fixed built-in rule set applies: the denials of 05-3 and the risk patterns in spec 05's design. Policy files and their UI stay in phase 4.
- **OQ-26:** the engine merges only in repos where the user turned merging on. Everywhere else a green PR gets `needs-review`.
- **OQ-27:** named locks and `yoru lock` are in phase 1. Locks declared in a policy file come with spec 05.
- **OQ-28:** D20 covers spec 01 only. Every spec 02 PR waits for the owner until the owner says otherwise.
- **OQ-29:** the agent commits; the engine rebases, checks, reviews, pushes and opens the PR.
