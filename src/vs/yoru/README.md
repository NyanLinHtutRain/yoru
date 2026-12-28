# `src/vs/yoru/`

Top-level source folder for YORU-specific code inside the Code-OSS fork. Keeping YORU code isolated here (and in `extensions/yoru-*`) keeps upstream Code-OSS merges small; see `AGENTS.md` and `docs/DEVELOPMENT.md`.

## Layout

| Folder | Purpose | Target environment |
| --- | --- | --- |
| [`common/`](common/README.md) | Shared types, YORU color token IDs, and engine IPC protocol | `common` (pure JS/TS) |
| [`browser/`](browser/README.md) | Workbench contributions and UI parts (agents grid, specs view, orchestrator chat, inbox) | `browser` (DOM/Web) |
| [`node/`](node/README.md) | The YORU engine process | `node` (Node.js, no Electron) |
| [`electron-main/`](electron-main/README.md) | YORU engine process lifecycle and local socket management | `electron-main` (Node + Electron main) |

## Layer rules

- Each subfolder follows Code-OSS's target-environment layering rules enforced by `local/code-layering` in `eslint.config.js`, `build/checker/layersChecker.ts`, and `build/checker/layersTypeCheck.ts`.
- Upstream `src/vs/` modules must not import from `src/vs/yoru/`, except at the minimal registered entry points listed in `docs/DEVELOPMENT.md` (such as `src/vs/yoru/browser/yoru.contribution.ts`).
- Every YORU workbench feature registers through Code-OSS contribution points (`registerWorkbenchContribution`, view containers, editor panes) rather than patching upstream files.
