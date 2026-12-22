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

Mapped onto VS Code chrome theme keys in `extensions/yoru-theme/themes/yoru-dark.json` (which includes `../../theme-defaults/themes/dark_modern.json`) and `extensions/yoru-theme/themes/yoru-light.json` (which includes `../../theme-defaults/themes/light_modern.json`), plus YORU's own registered color IDs. **YORU Dark** is the default workbench theme via `product.json` (`configurationDefaults["workbench.colorTheme"] = "YORU Dark"`). The automated node test `src/vs/yoru/test/node/yoruThemeDefaults.test.ts` locks this default and verifies both themes against Dark Modern and Light Modern in CI.

#### Chrome theme key mapping
Both YORU Dark and YORU Light override only the VS Code chrome keys listed below (plus the 6 `yoru.*` chrome tokens and 7 `yoru.agentState.*` tokens). Every other workbench, editor, syntax, semantic, diff, git decoration, diagnostic, terminal, and selection color is inherited unchanged from VS Code's Dark Modern / Light Modern themes.

| Surface | Theme key | Token | YORU Dark | YORU Light | Notes |
|---|---|---|---|---|---|
| Title bar | `titleBar.activeBackground` | `yoru.frame` | `#2A120C` | `#F3E9E2` | Active window title bar frame |
| Title bar | `titleBar.inactiveBackground` | `yoru.surface` | `#1E0E0A` | `#FBF6F2` | Inactive window title bar |
| Activity bar | `activityBar.background` | `yoru.frame` | `#2A120C` | `#F3E9E2` | Side activity bar frame |
| Activity bar | `activityBar.activeBorder` | `yoru.brand` | `#C04000` | `#A0360A` | Active view indicator bar |
| Activity bar | `activityBarTop.activeBorder` | `yoru.brand` | `#C04000` | `#A0360A` | Active indicator when activity bar is at top/bottom |
| Activity bar | `activityBarBadge.background` | `yoru.brand` | `#C04000` | `#A0360A` | Notification badge fill (also inherited by panel & extension remote badges) |
| Activity bar | `activityBarBadge.foreground` | `yoru.onBrand` | `#FFF4EE` | `#FFFFFF` | Notification badge text |
| Side bar & panels | `sideBar.background` | `yoru.surface` | `#1E0E0A` | `#FBF6F2` | Primary and secondary side bar panels behind the editor |
| Side bar & panels | `sideBarSectionHeader.background` | `yoru.surface` | `#1E0E0A` | `#FBF6F2` | Side bar collapsible section headers |
| Side bar & panels | `panel.background` | `yoru.surface` | `#1E0E0A` | `#FBF6F2` | Bottom panel behind the editor |
| Side bar & panels | `panelTitle.activeBorder` | `yoru.brand` | `#C04000` | `#A0360A` | Active panel tab underline |
| Status bar | `statusBar.background` | `yoru.frame` | `#2A120C` | `#F3E9E2` | Active workspace status bar frame |
| Status bar | `statusBar.inactiveBackground` | `yoru.surface` | `#1E0E0A` | `#FBF6F2` | Inactive window status bar |
| Status bar | `statusBar.noFolderBackground` | `yoru.surface` | `#1E0E0A` | `#FBF6F2` | Status bar when no folder is open |
| Status bar | `statusBar.debuggingBackground` | `yoru.brand` | `#C04000` | `#A0360A` | Status bar while debugging |
| Status bar | `statusBar.debuggingForeground` | `yoru.onBrand` | `#FFF4EE` | `#FFFFFF` | Status bar text while debugging |
| Status bar | `statusBar.focusBorder` | `yoru.focus` | `#E0693A` | `#C04000` | Status bar keyboard focus ring |
| Status bar | `statusBarItem.focusBorder` | `yoru.focus` | `#E0693A` | `#C04000` | Status bar item keyboard focus ring |
| Status bar | `statusBarItem.remoteBackground` | `yoru.brand` | `#C04000` | `#A0360A` | Remote indicator fill |
| Status bar | `statusBarItem.remoteForeground` | `yoru.onBrand` | `#FFF4EE` | `#FFFFFF` | Remote indicator text |
| Status bar | `statusBarItem.remoteHoverBackground` | `yoru.brandStrong` | `#8E2E12` | `#7A2610` | Remote indicator hover fill |
| Status bar | `statusBarItem.remoteHoverForeground` | `yoru.onBrand` | `#FFF4EE` | `#FFFFFF` | Remote indicator hover text |
| Buttons | `button.background` | `yoru.brand` | `#C04000` | `#A0360A` | Primary button fill |
| Buttons | `button.foreground` | `yoru.onBrand` | `#FFF4EE` | `#FFFFFF` | Primary button label |
| Buttons | `button.hoverBackground` | `yoru.brandStrong` | `#8E2E12` | `#7A2610` | Primary button hover / pressed fill |
| Focus | `focusBorder` | `yoru.focus` | `#E0693A` | `#C04000` | Global keyboard focus ring |
| Tabs | `editorGroupHeader.tabsBackground` | `yoru.surface` | `#1E0E0A` | `#FBF6F2` | Editor tab strip background |
| Tabs | `editorGroupHeader.connectedTabsBackground` | `yoru.frame` | `#2A120C` | `#F3E9E2` | Connected tab strip in editor groups and panels |
| Tabs | `tab.inactiveBackground` | `yoru.surface` | `#1E0E0A` | `#FBF6F2` | Inactive editor tab background |
| Tabs | `tab.activeBorderTop` | `yoru.brand` | `#C04000` | `#A0360A` | Active tab top accent bar (Modern themes keep `tab.activeBorder` matched to the editor background) |
| Tabs | `tab.selectedBorderTop` | `yoru.focus` | `#E0693A` | `#C04000` | Multi-selected tab top accent bar |
| Progress | `progressBar.background` | `yoru.brand` | `#C04000` | `#A0360A` | Workbench progress bar |
| Progress | `welcomePage.progress.foreground` | `yoru.brand` | `#C04000` | `#A0360A` | Welcome walkthrough progress bar |
| Links | `textLink.foreground` | `yoru.focus` | `#E0693A` | `#C04000` | Inline links in chrome (uses `yoru.focus` for WCAG AA >= 4.5:1 on both dark and light surfaces) |
| Links | `textLink.activeForeground` | `yoru.focus` | `#E0693A` | `#C04000` | Active / hovered inline links in chrome |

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
