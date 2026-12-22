# `src/vs/yoru/electron-main/`

Electron main-process integration for YORU: starting or connecting to the local YORU engine child process over a local socket, monitoring its health, and coordinating restarts.

## Layer rules (`electron-main`)

- **Allowed runtime APIs:** Node.js built-ins permitted by `eslint.config.js` (use `vs/base/common/path.js` instead of Node's `path`) and Electron main-process APIs. No DOM/browser APIs.
- **Allowed imports (`local/code-layering`):** `common`, `node`, `electron-utility`, and `electron-main` modules. Must not import from `browser` or `electron-browser`.
- **Disallowed types (`build/checker/layersChecker.ts`):** Raw Electron `ipcMain` is forbidden; use `validatedIpcMain` from `vs/base/parts/ipc/electron-main/ipcMain.js` instead.
- **Type-checked under:** `build/checker/tsconfig.electron-main.json`.
