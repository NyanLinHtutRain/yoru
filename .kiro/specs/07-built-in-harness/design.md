# 07 Built-in harness: design

## Engine: bundled OpenCode
- YORU bundles a pinned OpenCode release and runs it as YORU Agent, headless, with configuration generated for each run. Updates come with YORU releases; the user installs nothing.
- Why OpenCode: open source, works with almost any model provider, has file, edit, shell and search tools, permissions, MCP, skills, and a headless mode.
- A harness of our own is a later option, only if OpenCode limits us.
- Bundling follows OpenCode's license and keeps its notices (OQ-12).

## `yoru` adapter
- A new adapter in the engine (spec 02), id `yoru`, implementing the same `AgentAdapter` interface. It starts the bundled OpenCode in the task's worktree with a per-run config directory and maps OpenCode's JSON event stream to `AgentEvent`.
- Capabilities depend on the model chosen, as for any adapter, so the router can skip candidates (02-4).
- Models: the gateway endpoint (spec 06) or the user's own keys from the secret store. Keys are passed to the process through its environment only and never written to the profile, config or logs.

## Profile layout
```
.yoru/harness/<profile>/
  system.md        system prompt for the task type
  guardrails.yaml  generated from the YORU policy (spec 05); read-only here
  memory/          links to global and repo AGENTS.md, plus lessons.md
  tools.md         tool guidance: git, gh, tests, locks for this repo
  subagents/       reviewer.md, test-writer.md, ...
  skills/          skills loaded on demand
  scripts.yaml     repo commands: build, quick checks, browser tests (with lock names)
  plugins.yaml     MCP servers, with per-model rules
```
- Built-in profiles ship inside YORU: `feature`, `bugfix`, `ci-fix`, `review`, `merge`, `orchestrator`, `single-agent`.
- `plugins.yaml` carries per-model rules, for example "models that cannot load this server's tools run without it". This matches the lesson recorded for the engine in spec 02.

## Layers and overrides
Three layers, lowest to highest priority: built-in, user (`~/.yoru/harness/<profile>/`), repo (`.yoru/harness/<profile>/`).
- A file in a higher layer replaces the same file in a lower layer. `memory/`, `subagents/` and `skills/` merge by file name.
- `guardrails.yaml` is never hand-edited. It is produced by the policy merge of spec 05 (user, repo, org: the stricter rule wins), so a profile cannot loosen the policy.

## Generating a run's configuration
For each run the engine:
1. Resolves the profile for the task type through the layers, and records its identity (see Versions).
2. Writes a per-run directory outside the worktree with the generated files: OpenCode config (instructions from `system.md`, `memory/` and `tools.md`; permissions from `guardrails.yaml`; MCP servers from `plugins.yaml`; skills; subagents).
3. Points OpenCode at that directory through `OPENCODE_CONFIG` and its related environment settings, and gives it explicit access to the worktree and repo folders so a background run is never auto-rejected.
4. Deletes the per-run directory when the run ends.

## External harnesses
Each adapter gets a translation from the same profile for the parts its agent supports:

| Part | Translated to, where supported |
|---|---|
| system prompt, memory, tool guidance | the agent's instruction file or prompt addition for the run |
| guardrails | the per-agent permission file of spec 05 (unchanged) |
| skills | the agent's skills location for the run |
| plugins | the agent's MCP configuration for the run |
Parts an agent does not support are skipped and listed in the UI, as spec 05 does for unenforced rules.

## Versions
- A profile version is a content hash of the resolved files (all layers merged), plus the profile name.
- The `runs` table (spec 02) gets a `profile_ref` column holding that hash and name. The resolved files are stored by hash in the engine's data folder, so any run can be reproduced and diffed.

## Learning loop (after phase 5)
Inputs the engine already has: CI results, review findings, `needs-review` labels, fix rounds per task, and the user's corrections (messages sent back to a task, edits in the Review inbox).
- When a batch ends and the loop is on, a proposer run reads the batch's evidence and writes proposals: a patch to one profile file plus the evidence behind it (task ids, CI log excerpts, review text).
- Proposals show in the Review inbox (spec 04). Approving one commits the edit to the user or repo layer like any code change; rejecting it records the rejection so it is not proposed again unchanged.
- No edit is applied without approval. Every applied edit is a new profile version.
- Optional later step: compare two profile versions on similar tasks and keep the better one.
- Reference for ideas only: Harness² (google-research/harness2, Apache 2.0). No code is copied. If any is used later, it is used under Apache 2.0 with its notices kept.

## Build order
- After phase 1: bundled OpenCode, built-in profiles, the `yoru` adapter, config generation, `profile_ref`. YORU can then run tasks on its own.
- After phase 5: the learning loop.
- Dependency note: the guardrail translation depends on spec 05's policy merge and OpenCode translation, which are earlier than spec 05's phase. See OQ-15.

## Fit with other specs
| Spec | Change |
|---|---|
| 02 engine | New `yoru` adapter; router includes it; `runs.profile_ref` |
| 04 specs-orchestrator | Orchestrator chat and single-agent mode default to YORU Agent when no external agent is set (OQ-11) |
| 05 guardrails | `guardrails.yaml` is generated from the policy; OpenCode translation is shared with the `opencode` adapter |
| 06 credits | YORU Agent is the main consumer of credits |

## Testing
- Profile resolution tests: layers, merge by file name, stricter guardrail wins.
- Config generation tests: golden files per profile for OpenCode and for each external adapter's supported parts.
- Adapter tests with OpenCode's headless mode against a fake model endpoint: events map correctly, stop works, no key appears in any file or log.
- Live test per release: one task from branch to PR in a throwaway repo with no other agent installed.
- Learning loop: proposals carry evidence, and nothing changes on disk before approval.
