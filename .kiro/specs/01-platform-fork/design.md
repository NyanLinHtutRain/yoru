# 01 Platform fork: design

## Base
- Fork `microsoft/vscode` at a pinned stable tag. Track upstream in a branch `upstream`; YORU's `main` merges it monthly.
- License: Code-OSS is MIT. Keep its notices. YORU's own code is MIT (D18), in `LICENSE-YORU.txt`; upstream's `LICENSE.txt` stays untouched.

## Product configuration
`product.json` sets:
- `nameShort` / `nameLong`: YORU; `applicationName`: `yoru`; `dataFolderName`: `.yoru` (separate from `.vscode` and `.kiro`).
- `extensionsGallery`: Open VSX endpoints.
- Telemetry: disabled by default; `enableTelemetry` user setting off.
- Update URL: YORU's update server (phase 6).

## Folder layout for YORU code
```
src/vs/yoru/
  common/        shared types, IPC protocol to the engine
  browser/       workbench parts: agents grid, specs view, orchestrator chat, inbox
  electron-main/ engine process management
extensions/yoru-theme/      YORU Dark, YORU Light
extensions/yoru-specs/      spec language support (EARS highlighting, task checkboxes)
```
Workbench parts register through Code-OSS's normal contribution points (`registerWorkbenchContribution`, view containers, editor panes), so upstream files rarely change.

## Theme
- A built-in theme extension defines YORU Dark and YORU Light by inheriting VS Code's Dark Modern and Light Modern and overriding only chrome keys (title bar, activity bar, status bar, buttons, focus, tabs, progress) plus YORU's own color ids registered with `registerColor` (for grid frames and agent states).
- Token colors, diff, git decorations, diagnostics and terminal colors are not overridden.

## Engine process
The main process starts the YORU engine (spec 02) as a child process on launch, or connects to one already running, over a local socket. If the engine stops, the app shows a banner and restarts it.

## Build and release
- Build with the upstream gulp tasks plus a YORU step for product config and theme.
- macOS: sign with a Developer ID certificate, notarise, ship DMG and update zip.
- CI on GitHub Actions: build, unit tests, a smoke test that launches YORU and opens a folder.

## Upstream merge routine
1. Move `upstream` to the new tag with one commit whose tree is the tag (release tags come from separate branches, so a plain fast-forward is not possible), then merge it into a branch off `main` with a merge commit. See `docs/DEVELOPMENT.md` for the exact commands.
2. Resolve conflicts, mostly in files listed in the upstream edits register.
3. Build, run YORU tests and the smoke test, then release.

## Testing
- Smoke test: launch, open folder, open file, run terminal, install one Open VSX extension.
- Theme test: snapshot of key surfaces in both themes; assert diff and token colors equal VS Code defaults.
