# Built-in harness: YORU Agent

Status: approved (2026-12-19). Now spec 07 (`.kiro/specs/07-built-in-harness/`), which owns the requirements and design; this file keeps the background and reasons.

## Why YORU needs one
YORU is an orchestrator: it drives external harnesses (Antigravity CLI, Claude Code, OpenCode, Codex, Kiro CLI) through adapters. Without a harness of its own:
- YORU does nothing until the user installs at least one external agent, including the orchestrator chat and single-agent mode;
- YORU credits work only through harnesses that accept a custom model endpoint;
- guardrails depend on each harness's own permission system, with gaps between them.

A built-in harness, **YORU Agent**, fixes all three. External harnesses still plug in as before.

## Terms
- **Harness**: the system around a model that lets it act as an agent: prompts, tools, memory, skills, orchestration.
- **YORU Agent**: the harness bundled with YORU.
- **Harness profile**: a folder of plain files that defines how a harness behaves for a task type.

## Reference: Harness² (google-research/harness2)
Harness² (Apache 2.0, https://github.com/google-research/harness2) is a research framework for improving a harness automatically. It is not a coding agent to embed: it runs an existing agent (OpenCode by default, or Codex) as its executor, is Python on Linux, built for benchmarks, and is not an officially supported Google product.

What YORU takes from it, as ideas, in our own words:
1. **A harness has editable parts.** Harness² names eight: system prompt, guardrails, memory, tool guidance, subagents, skills, scripts, plugins.
2. **Improve the harness, not the model.** It proposes edits to those parts, tries them, and keeps what works (Propose, Probe, Compose), and it saves evidence-backed lessons for later tasks. One step improved its benchmark scores by up to 11.8 points with the model unchanged.

YORU does not copy Harness² code. If any is used later, it is used under Apache 2.0 with its notices.

## Design
### 1. Engine: bundled OpenCode
- YORU bundles a pinned OpenCode release and runs it as YORU Agent, headless, with configuration generated per run.
- Why OpenCode: open source, works with almost any model provider, has file, edit, shell and search tools, permissions, MCP and skills, and a headless mode. Harness² uses it as its default executor too.
- The user installs nothing extra; updates come with YORU releases.
- Our own harness is a later option, only if OpenCode limits us.

### 2. Harness profiles (the eight parts)
```
.yoru/harness/<profile>/
  system.md        system prompt for the task type
  guardrails.yaml  generated from the YORU policy (spec 05); read-only here
  memory/          links to global and repo AGENTS.md, plus lessons.md
  tools.md         tool guidance: git, gh, tests, locks for this repo
  subagents/       reviewer.md, test-writer.md, ...
  skills/          skills loaded on demand
  scripts.yaml     repo commands: build, quick checks, browser tests (with lock names)
  plugins.yaml     MCP servers, with per-model rules (for example models that cannot load a server's tools)
```
- Built-in profiles: `feature`, `bugfix`, `ci-fix`, `review`, `merge`, `orchestrator`, `single-agent`.
- Users and repos can override any file; the stricter guardrail always wins.
- YORU generates YORU Agent's configuration from the profile for each run. Where an external harness supports the same parts (prompt, memory, skills, MCP), YORU generates its configuration from the same profile, so every agent gets the same rules.

### 3. Models
- YORU Agent runs on YORU credits through the gateway (spec 06) or on the user's own keys (Google AI Studio, OpenRouter, Anthropic, OpenAI, others).
- The router (spec 02) treats it as one more agent in the cost order.

### 4. Learning loop (later phase)
YORU already has real feedback that benchmarks lack: CI passed or failed, review findings, `needs-review` labels, number of fix rounds, and the user's corrections.
- After each batch, YORU proposes small profile edits backed by that evidence, for example a new lesson, better tool guidance, or a clearer system prompt.
- The user approves each edit before it is used. Edits are versioned like code. No silent self-modification.
- Optional: compare two profile versions on similar tasks and keep the better one.

## Requirements (draft, EARS)
- 07-1 THE SYSTEM SHALL include a built-in agent that runs tasks with no external agent installed.
- 07-2 THE SYSTEM SHALL let the built-in agent use YORU credits or the user's own model keys.
- 07-3 THE SYSTEM SHALL generate the built-in agent's configuration for every run from a harness profile and the YORU policy.
- 07-4 WHERE an external harness supports a profile part, THE SYSTEM SHALL generate that part of its configuration from the same profile.
- 07-5 THE SYSTEM SHALL let users and repos override profile files, and SHALL apply the stricter guardrail when two levels disagree.
- 07-6 WHEN a batch finishes and the learning loop is on, THE SYSTEM SHALL propose profile edits with the evidence behind each, and SHALL apply none until the user approves.
- 07-7 THE SYSTEM SHALL record which profile version every run used.

## Fit with the other specs
| Spec | Change |
|---|---|
| 02 engine | Adds a `yoru` adapter for YORU Agent; router includes it in the cost order |
| 04 specs-orchestrator | Orchestrator chat and single-agent mode default to YORU Agent when no external agent is set (OQ-11) |
| 05 guardrails | Profiles' `guardrails.yaml` is generated from the policy |
| 06 credits | YORU Agent is the main consumer of credits |

## Phases
- After phase 1 (engine): bundle OpenCode, built-in profiles, the `yoru` adapter. YORU can then run tasks on its own early.
- After phase 5 (credits): the learning loop, in v1.

## Open questions
- OQ-12: Does OpenCode's license allow bundling it in a paid product, and what notices are needed?
- Learning loop timing: in v1 (D16).
- OQ-14: Which model is YORU Agent's default on YORU credits?
