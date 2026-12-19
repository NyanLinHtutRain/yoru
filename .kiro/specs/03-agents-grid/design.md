# 03 Agents grid: design

## Where it lives
A workbench part in `src/vs/yoru/browser/agentsGrid/`. The grid replaces the editor area's content while agents run in that window, using Code-OSS's editor group grid; the user's normal editors remain one click away (toggle "Agents / Editors").

## Layout
- Each cell is an editor group holding one `AgentWorkspaceEditor` (a custom `EditorPane`, input type `yoru.agentWorkspace`, keyed by task id).
- Layout is applied with the editor groups service's grid layout API:
  - 1: one group.
  - 2: two columns.
  - 3: two rows; top row two columns, bottom row one.
  - 4: two rows of two.
- A `GridController` listens to engine events (`task.started`, `task.ended`) for tasks assigned to this window and re-applies the layout.

## Window assignment
The engine assigns tasks to windows; the main process tracks windows that show the grid. New task: first window with fewer than four cells, else open a new window (`yoru.newAgentsWindow`). Assignment is stored so a reload restores the same cells.

## AgentWorkspaceEditor (one cell)
```
┌ header: task · agent · model · state · 12m · $0.08     [⏸][■][↗][⋯] ┐
├ tree / changed ┬ editor / diff ─────────────────────────────────────┤
│ ▸ src          │                                                    │
│   M a.ts       │   Monaco diff editor (base vs worktree)            │
│   A b.ts       │                                                    │
├────────────────┴────────────────────────────────────────────────────┤
│ activity: > run_command dotnet test …   agent: fixed the null check │
└─────────────────────────────────────────────────────────────────────┘
```
- File tree and changed files: a small tree widget over the worktree's file system provider; changed files from `git status` plus `git diff <base>...` refreshed on file events (debounced 300 ms).
- Editor and diff: embedded Monaco code editor and diff editor widgets, read-only while the agent runs; models come from the worktree files and from the base commit (`git show <base>:<path>`).
- Activity stream: a virtualised list of engine events for the task's runs, with filters (messages, commands, files, errors).
- Header shows state colors from `docs/DESIGN-SYSTEM.md`.

## Take over
Stops the run through the engine, marks the task `stopped (taken over)`, opens the worktree in a new normal window, and removes the cell. The user can later hand the task back ("resume with agent").

## Write protection
Worktrees with a running task are registered as read-only resources for the editor service in every window, and the single-agent chat refuses to target them.

## Performance
- One file watcher per worktree, with the exclude list; watchers stop when the cell closes.
- Diff recomputed only for the selected file; changed-files list from git, not from watching every file.
- Activity list keeps the last 5,000 events in memory per cell; older ones load on scroll from the engine.

## Testing
- Layout tests for 1 to 6 tasks (second window at five).
- Cell tests with a fake engine that writes files: changed list and diff update within one second.
- A performance test with four fake agents writing continuously while measuring input latency.
