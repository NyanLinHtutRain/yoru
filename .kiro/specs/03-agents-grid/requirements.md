# 03 Agents grid: requirements

Up to four agent mini IDEs in one window, laid out by how many agents run.

## 03-1 Layout by count
As a user, I want to see every running agent at once without arranging windows.
- WHILE one agent runs in a window, THE SYSTEM SHALL show it as one cell filling the grid.
- WHILE two run, THE SYSTEM SHALL show two cells side by side.
- WHILE three run, THE SYSTEM SHALL show two cells on top and one full-width cell below.
- WHILE four run, THE SYSTEM SHALL show a 2x2 grid.
- WHEN an agent finishes and its cell closes, THE SYSTEM SHALL step the layout down to match the remaining count.

## 03-2 Four per window
- THE SYSTEM SHALL show at most four cells in one window.
- WHEN a fifth agent starts, THE SYSTEM SHALL open a new window that follows the same layout rules.
- WHEN a new agent starts and an existing window has a free cell, THE SYSTEM SHALL place it there (D13).

## 03-3 Agent cell is a mini IDE
As a user, I want each cell to work like an IDE for that agent's worktree, not just a log.
- THE SYSTEM SHALL show in each cell: a header (task, agent, model, state, elapsed time, cost), a file tree of the worktree, a live list of changed files, an editor and diff area, and an activity stream.
- WHEN the agent writes a file, THE SYSTEM SHALL update the changed-files list and any open diff within one second.
- WHEN the user selects a changed file, THE SYSTEM SHALL show its diff against the task's base commit.
- THE SYSTEM SHALL let the user open any file in the worktree read-only while the agent runs.

## 03-4 Actions
- THE SYSTEM SHALL offer per cell: stop, pause, resume, retry, take over, open PR, approve and merge (when the task needs review), and send back with a comment.
- WHEN the user chooses take over, THE SYSTEM SHALL stop the agent and open the worktree as a normal YORU workspace window, editable.
- WHEN the user focuses a cell, THE SYSTEM SHALL show it full size in the grid area, and return to the grid on the same action.

## 03-5 Safety in the grid
- WHILE an agent runs in a worktree, THE SYSTEM SHALL prevent the user's own edits and YORU's single-agent chat from writing to that worktree, unless the user takes over.

## 03-6 Performance
- WHILE four agents run, THE SYSTEM SHALL keep typing latency in the user's own editor under 50 ms on a 16 GB Apple Silicon Mac.
- THE SYSTEM SHALL exclude build and dependency folders (`node_modules`, `bin`, `obj`, `dist`, `.next`) from cell file watching by default.
