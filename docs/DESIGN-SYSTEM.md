# Design system

## Brand
- Name: **YORU**.
- Brand color: **mahogany**. Not purple (Kiro), not blue (VS Code).

## Colors
YORU's own chrome uses mahogany. Everything that carries meaning for code stays standard VS Code, so developers read it without learning anything new.

### YORU chrome (mahogany)
Proposed palette; a designer finalises it (see OPEN-QUESTIONS).
| Token | Dark theme | Light theme | Used for |
|---|---|---|---|
| `yoru.brand` | `#C04000` | `#A0360A` | Primary buttons, links, active indicators, logo |
| `yoru.brandStrong` | `#8E2E12` | `#7A2610` | Pressed states, selected agent cell border |
| `yoru.frame` | `#2A120C` | `#F3E9E2` | Title bar, activity bar, agents grid frame |
| `yoru.surface` | `#1E0E0A` | `#FBF6F2` | Panels behind the editor |
| `yoru.onBrand` | `#FFF4EE` | `#FFFFFF` | Text on brand color |
| `yoru.focus` | `#E0693A` | `#C04000` | Focus rings |

Mapped onto VS Code theme keys such as `titleBar.*`, `activityBar.*`, `statusBar.*`, `button.*`, `focusBorder`, `tab.activeBorder`, `progressBar.background`, plus YORU's own keys for the agents grid.

### Kept standard (VS Code defaults)
- Syntax highlighting (token colors).
- Diff colors: inserted green, removed red, and the diff gutter.
- Git decorations: modified, added, deleted, untracked, conflict.
- Diagnostics: error, warning, info, hint.
- Terminal ANSI colors.
- Search and selection highlights.

### Agent state colors
Used in agent cell headers and the queue. Chosen not to clash with diff and diagnostic colors.
| State | Color |
|---|---|
| running | mahogany pulse (`yoru.brand`) |
| waiting for CI | amber |
| fixing | orange |
| needs review | violet outline |
| merged | green check |
| failed | red |
| queued, waiting | grey |

## Agents grid layout
Running agents in a window decide the layout:
```
1          2              3                4
┌──────┐   ┌─────┬─────┐  ┌─────┬─────┐    ┌─────┬─────┐
│  1   │   │  1  │  2  │  │  1  │  2  │    │  1  │  2  │
│      │   │     │     │  ├─────┴─────┤    ├─────┼─────┤
└──────┘   └─────┴─────┘  │     3     │    │  3  │  4  │
                          └───────────┘    └─────┴─────┘
```
- At most four per window. The fifth opens a new window that follows the same rules.
- When an agent finishes, its cell closes and the layout steps down (4 to 3, 3 to 2, ...).
- The orchestrator chat stays in the right panel.
- Each cell: header (task, agent, model, state, cost), file tree, changed files, editor or diff, activity stream, actions.

## Typography and icons
- Code font: user setting (default as VS Code).
- UI font: system UI font.
- Icons: VS Code codicons, plus a small YORU icon set for agent states.
