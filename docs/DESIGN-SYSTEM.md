# Design system

## Brand
- Name: **YORU**.
- Brand color: **mahogany**. Not purple (Kiro), not blue (VS Code).

## Colors
YORU's own chrome uses mahogany. Everything that carries meaning for code stays standard VS Code, so developers read it without learning anything new.

### YORU chrome (mahogany)
Proposed palette; a designer finalises it (see OPEN-QUESTIONS, OQ-02). Registered via `registerColor` in `src/vs/yoru/common/yoruColors.ts` with defaults for all four VS Code color schemes so YORU's own UI stays readable under any theme.
| Token | Dark theme | Light theme | HC Dark (proposed) | HC Light (proposed) | Used for |
|---|---|---|---|---|---|
| `yoru.brand` | `#C04000` | `#A0360A` | `#FF7A3D` | `#802400` | Primary buttons, links, active indicators, logo |
| `yoru.brandStrong` | `#8E2E12` | `#7A2610` | `#FFA070` | `#5C1800` | Pressed states, selected agent cell border |
| `yoru.frame` | `#2A120C` | `#F3E9E2` | `#000000` | `#FFFFFF` | Title bar, activity bar, agents grid frame |
| `yoru.surface` | `#1E0E0A` | `#FBF6F2` | `#0A0402` | `#FFFDFB` | Panels behind the editor |
| `yoru.onBrand` | `#FFF4EE` | `#FFFFFF` | `#000000` | `#FFFFFF` | Text on brand color |
| `yoru.focus` | `#E0693A` | `#C04000` | `#FF945E` | `#8F2A00` | Focus rings |

Mapped onto VS Code theme keys such as `titleBar.*`, `activityBar.*`, `statusBar.*`, `button.*`, `focusBorder`, `tab.activeBorder`, `progressBar.background`, plus YORU's own keys for the agents grid.

### Kept standard (VS Code defaults)
- Syntax highlighting (token colors).
- Diff colors: inserted green, removed red, and the diff gutter.
- Git decorations: modified, added, deleted, untracked, conflict.
- Diagnostics: error, warning, info, hint.
- Terminal ANSI colors.
- Search and selection highlights.

### Agent state colors
Used in agent cell headers and the queue. Chosen not to clash with VS Code diff, git decoration, or diagnostic colors. Hex values below are **proposals** until a designer finalises the palette (OQ-02). Registered via `registerColor` in `src/vs/yoru/common/yoruColors.ts`.
| State | Token | Color | Dark (proposed) | Light (proposed) | HC Dark (proposed) | HC Light (proposed) |
|---|---|---|---|---|---|---|
| running | `yoru.agentState.running` | mahogany pulse (`yoru.brand`) | `#C04000` (`yoru.brand`) | `#A0360A` (`yoru.brand`) | `#FF7A3D` (`yoru.brand`) | `#802400` (`yoru.brand`) |
| waiting for CI | `yoru.agentState.waitingForCi` | amber | `#E5B53B` | `#9A6700` | `#FFCA4B` | `#754C00` |
| fixing | `yoru.agentState.fixing` | orange | `#F08A4B` | `#B54D04` | `#FFA366` | `#8F3D00` |
| needs review | `yoru.agentState.needsReview` | violet outline | `#A87FFB` | `#6D3EC7` | `#C7A6FF` | `#4F21A8` |
| merged | `yoru.agentState.merged` | green check | `#34C78A` | `#167A52` | `#5EE8AE` | `#0C593A` |
| failed | `yoru.agentState.failed` | red | `#E85D70` | `#BA1C34` | `#FF7588` | `#8C0F24` |
| queued, waiting | `yoru.agentState.queued` | grey | `#949AA3` | `#5C636E` | `#C2C8D1` | `#3F454F` |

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
