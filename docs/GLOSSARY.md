# Glossary

| Term | Meaning |
|---|---|
| Agent | An AI coding tool YORU drives, such as Antigravity CLI, Claude Code, OpenCode, Codex or Kiro CLI |
| Harness | The system around a model that lets it act as an agent: prompts, tools, memory, skills, orchestration |
| YORU Agent | YORU's built-in harness, based on bundled OpenCode |
| Harness profile | A folder of files defining how a harness behaves for one task type |
| Adapter | The engine code that starts, talks to and stops one kind of agent |
| ACP | Agent Client Protocol, a standard way for an app to drive a coding agent |
| Spec | A feature, bugfix or quick spec: `requirements.md`, `design.md`, `tasks.md` |
| EARS | Easy Approach to Requirements Syntax, for example "WHEN x, THE SYSTEM SHALL y" |
| Task | One unit of work from `tasks.md`; one task is one worktree, one branch, one PR |
| Run | One attempt at a task by an agent (work, a CI fix round, or the merge step) |
| Batch | Tasks started together; it gets one summary when the last finishes |
| Queue | Tasks waiting on dependencies or a free agent slot |
| Worktree | A separate working folder of the same git repo, on its own branch |
| Orchestrator | The chat and logic that turns specs into tasks and assigns them to agents |
| Agents grid | The window layout showing up to four agent cells |
| Agent cell | One mini IDE in the grid, for one running task |
| Take over | Open a task's worktree as a normal IDE window and continue by hand |
| Policy | Rules for agents, models, commands, secrets and merging |
| Lock | A named claim on a shared local resource, such as a port or a dev database |
| needs-review | Label on a PR that an agent may not merge |
| YORU credits | Prepaid usage of models through the YORU gateway |
| Gateway | YORU's server that forwards model requests with YORU's keys and meters them |
| Bring your own | Using the user's own agent logins and API keys instead of credits |
