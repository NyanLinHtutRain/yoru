# 04 Specs and orchestrator: design

## Specs view
A view container in the activity bar listing `.kiro/specs/*` per workspace folder, each with its phase (requirements, design, tasks) and task progress. A spec editor shows the three files as tabs with an approve button per phase.

## Spec format
- `requirements.md`: numbered requirements, each with a user story and EARS criteria.
- `design.md`: free Markdown; Mermaid diagrams rendered in preview.
- `tasks.md`: Kiro-style checkbox list. YORU adds optional trailing metadata that renders as plain text in other tools:
```
- [ ] 3. Build the inbox list
  - depends: 1, 2
  - agent: agy
  - [ ] 3.1 List endpoint
  - [ ]* 3.2 Pagination polish
```
Parser rules: top-level numbers are tasks, nested are sub-tasks, `*` after the checkbox is optional, `depends:` and `agent:`/`model:` lines are metadata.

## Drafting
Drafting runs use the user's chosen planning model with the repo's AGENTS.md and existing specs as context. Each phase writes its file, then stops for approval. No engine task is created while drafting.

## Orchestrator
- A chat participant in the auxiliary bar. Its tools are engine API calls only: `plan(specRef, taskRange)`, `start(plan)`, `status()`, `summary(batch)`, `stop(task)`, `retry(task)`. It does not edit code.
- `plan` builds the dependency graph from `tasks.md`, resolves agents with the router (spec 02) and shows a table: task, agent, model, depends on, estimated cost.
- The conversation is stored by the engine, so every window shows the same chat.
- After `start`, the chat turn ends. Status answers read engine state.

## Single-agent mode
A second chat mode bound to the current workspace. It uses the same adapters in the workspace folder (no worktree) and the same policy engine; supervision prompts come from the adapter's permission requests (ACP) or YORU's own approval UI.

## Review inbox
A view backed by the engine: tasks in `needs_review` or `failed`, plus open questions from batch summaries. Approve calls the engine merge with the recorded head SHA; send back creates a `work` run with the comment appended.

## Tick on merge
When the engine merges a task's PR, it commits the ticked checkbox to `tasks.md` on the default branch through a small follow-up PR, or includes it in the task branch before merge when the policy allows (default: include in the task branch).

## Testing
- Parser tests on Kiro-format files with and without YORU metadata.
- Plan tests: dependency graphs, cycles rejected with a clear message.
- Orchestrator tests with a fake engine: plan, start, status, no model calls while waiting.
