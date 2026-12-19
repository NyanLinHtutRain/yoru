# 02 Engine: requirements

The engine runs tasks from start to merged PR without a human: worktrees, agents, routing, CI, merge rules, limits, summaries.

## 02-1 Task and queue
As a user, I want to give YORU tasks and have them run in the right order.
- THE SYSTEM SHALL store each task with its repo, spec reference, prompt, dependencies, batch, agent choice, state and history.
- WHEN a task has dependencies, THE SYSTEM SHALL start it only after every dependency's PR is merged, and SHALL rebase it on the latest default branch first.
- IF a dependency is closed without merging, or finishes without a PR, THEN THE SYSTEM SHALL stop the task and say why.
- THE SYSTEM SHALL report a task's state as one of: waiting, queued, running, waiting for CI, fixing, merging, needs review, merged, failed, stopped.

## 02-2 Worktrees
- WHEN a task starts, THE SYSTEM SHALL give it its own git worktree on a new branch `<type>/<name>`, reusing a free pooled worktree when one exists.
- WHEN a task's PR is merged or closed, THE SYSTEM SHALL return its worktree to the pool.
- IF a worktree has uncommitted changes or unmerged commits, THEN THE SYSTEM SHALL NOT delete it.

## 02-3 Agents
- THE SYSTEM SHALL drive agents through adapters: Antigravity CLI, Claude Code and OpenCode in v1, plus YORU Agent (spec 07); Codex, Kiro CLI and any ACP agent next.
- THE SYSTEM SHALL stream each run's events (messages, commands, file reads and writes, errors, token use) to the UI.
- THE SYSTEM SHALL let the user stop, pause, resume and retry a run.

## 02-4 Routing and limits
As a user, I want the cheapest capable agent used first.
- THE SYSTEM SHALL pick an agent and model from the user's cost order unless the task names one.
- IF a task needs a capability (for example MCP access to a tracker) that a candidate model lacks, THEN THE SYSTEM SHALL skip that candidate.
- WHEN an agent's quota is exhausted, THE SYSTEM SHALL move queued work to the next candidate.
- THE SYSTEM SHALL enforce per-agent and total concurrency limits; extra runs wait as queued, and waiting for CI does not count.

## 02-5 Before the PR
- WHEN the agent reports the work done, THE SYSTEM SHALL require, in order: rebase on the latest default branch, quick local checks, an independent review by a different model, then push and open the PR.
- THE SYSTEM SHALL write the PR body with what changed, why, how it was tested, and what the review found, plus any tracker id the task carries.

## 02-6 CI loop
- WHILE a PR's checks run, THE SYSTEM SHALL wait without using model tokens.
- WHEN a check fails, THE SYSTEM SHALL give the failed checks and their log tails to the same agent on the same branch, up to N rounds (default 3).
- IF the failure is not caused by the branch (for example a flaky test that passes on re-run, a broken default branch, or a new security advisory), THEN THE SYSTEM SHALL say so on the PR and SHALL NOT let the agent change unrelated code.
- IF checks still fail after N rounds, THEN THE SYSTEM SHALL comment on the PR, mark the task failed, and notify the user.

## 02-7 Merge
- WHEN every required check passes, THE SYSTEM SHALL apply the merge policy (spec 05): merge, or label `needs-review` and wait.
- THE SYSTEM SHALL merge only the exact commit whose checks passed.

## 02-8 Summaries and notifications
- WHEN the last task of a batch finishes, THE SYSTEM SHALL write a summary: done, waiting for you, failed or stopped, open questions; and SHALL notify the user.
- THE SYSTEM SHALL count a PR as waiting for you only while it is open.

## 02-9 Resilience
- IF the machine restarts or the engine crashes, THEN THE SYSTEM SHALL mark interrupted runs as stopped and offer to resume them.
- WHILE no UI window is open, THE SYSTEM SHALL keep running tasks.
