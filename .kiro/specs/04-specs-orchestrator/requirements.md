# 04 Specs and orchestrator: requirements

Spec-driven development in the style of Kiro's methodology, an orchestrator that turns specs into queued tasks, a single-agent mode, and a review inbox.

## 04-1 Specs
As a user, I want to plan features as specs before any code is written.
- THE SYSTEM SHALL support feature specs (requirements, design, tasks), bugfix specs (bug analysis with current, expected and unchanged behaviour, design, tasks), and quick specs.
- THE SYSTEM SHALL store specs in `.kiro/specs/<name>/` with Kiro-compatible file names.
- WHEN the user starts a spec from chat or the Specs view, THE SYSTEM SHALL draft `requirements.md` with user stories and EARS acceptance criteria, then wait for approval before drafting `design.md`, then before drafting `tasks.md`.
- THE SYSTEM SHALL let the user edit every spec file directly.

## 04-2 Tasks with dependencies
- THE SYSTEM SHALL read tasks and sub-tasks from `tasks.md`, including optional sub-tasks marked `*`.
- THE SYSTEM SHALL support, per task, an optional dependency list and an optional agent or model hint, in a format that Kiro still reads as plain Markdown.
- WHEN all required sub-tasks of a task are done, THE SYSTEM SHALL mark the parent done.
- WHEN a task's PR is merged, THE SYSTEM SHALL tick it in `tasks.md` through a commit in that PR or the next one.

## 04-3 Requirement analysis
- WHEN the user asks, THE SYSTEM SHALL list requirements with no task, tasks with no requirement, conflicting criteria, and criteria with no test.
- WHERE the user enables it, THE SYSTEM SHALL generate property-based test tasks from acceptance criteria.

## 04-4 Orchestrator chat
As a user, I want to run a spec by talking to one assistant.
- THE SYSTEM SHALL provide an orchestrator chat in the right panel of every window, and every window SHALL show the same conversation (D14).
- WHEN the user asks to run a spec or a set of tasks, THE SYSTEM SHALL create one engine task per spec task, with dependencies from `tasks.md`, one batch, and agents from routing; and SHALL show the plan before starting.
- THE SYSTEM SHALL answer status questions from engine state and batch summaries without starting agents.
- THE SYSTEM SHALL NOT keep a model session open while waiting for tasks.

## 04-5 Single-agent mode
As a user, I want YORU to also work like a normal agentic IDE.
- THE SYSTEM SHALL let the user chat with one chosen agent about the current workspace, with the agent editing files in place under the same policy.
- WHERE the user prefers supervision, THE SYSTEM SHALL ask before each file change or command; otherwise it SHALL follow the policy.

## 04-6 Review inbox
- THE SYSTEM SHALL list every open PR waiting for the user, with the reason (for example migration, permissions, money, CI failed N times) and the batch summary's open questions.
- WHEN the user approves an item, THE SYSTEM SHALL merge the exact head commit whose checks passed.
- WHEN the user sends an item back with a comment, THE SYSTEM SHALL start a run on the same task with that comment.

## 04-7 Steering and knowledge
- THE SYSTEM SHALL load a global AGENTS.md and the repo's AGENTS.md into every agent run, and skills only when relevant.
- WHEN the user corrects an agent and asks to remember it, THE SYSTEM SHALL add one line to the repo's AGENTS.md lessons section.
