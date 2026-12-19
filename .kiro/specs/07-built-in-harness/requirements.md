# 07 Built-in harness: requirements
YORU Agent is YORU's own harness, based on bundled OpenCode. It lets YORU run tasks with no other agent installed, makes YORU credits work fully, and gives every agent the same rules through harness profiles. Background: [docs/HARNESS.md](../../../docs/HARNESS.md).

## 07-1 Built-in agent
As a user, I want YORU to work on its own, so I do not have to install another agent first.
- THE SYSTEM SHALL include a built-in agent, YORU Agent, that runs tasks with no external agent installed.
- THE SYSTEM SHALL offer YORU Agent to the router (spec 02) as one more agent in the cost order, and to the orchestrator chat and single-agent mode (spec 04) as their default when no external agent is set.

## 07-2 Models
As a user, I want YORU Agent to run on credits or on my own keys.
- THE SYSTEM SHALL let YORU Agent use YORU credits through the gateway (spec 06) or the user's own model keys.

## 07-3 Profiles drive every run
As a user, I want one place that defines how an agent behaves for a kind of task.
- THE SYSTEM SHALL define a harness profile as a folder of plain files with eight parts: system prompt, guardrails, memory, tool guidance, subagents, skills, scripts and plugins.
- THE SYSTEM SHALL ship built-in profiles for these task types: `feature`, `bugfix`, `ci-fix`, `review`, `merge`, `orchestrator` and `single-agent`.
- WHEN a run of YORU Agent starts, THE SYSTEM SHALL generate its configuration for that run from the harness profile and the YORU policy (spec 05).

## 07-4 Same rules for external agents
As a user, I want my other agents to follow the same profile where they can.
- WHERE an external harness supports a profile part, THE SYSTEM SHALL generate that part of its configuration from the same profile.

## 07-5 Overrides
As a user, I want to change a profile for myself or for one repo.
- THE SYSTEM SHALL let users and repos override any profile file.
- IF two levels disagree on a guardrail, THEN THE SYSTEM SHALL apply the stricter one.

## 07-6 Learning loop
As a user, I want the harness to get better from real results, without changing itself behind my back.
- WHEN a batch finishes and the learning loop is on, THE SYSTEM SHALL propose profile edits with the evidence behind each one.
- THE SYSTEM SHALL apply no proposed edit until the user approves it.

## 07-7 Traceability
- THE SYSTEM SHALL record which profile version every run used.

## Notes
- 07-6 is in v1 (D16) and is built after phase 5.
- OpenCode's license and notices are OQ-12; bundling does not start before it is answered.
- YORU Agent's default model on YORU credits is OQ-14.
