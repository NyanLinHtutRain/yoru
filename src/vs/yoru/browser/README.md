# `src/vs/yoru/browser/`

YORU workbench parts and browser-layer UI: the agents grid, agent workspace pane, specs view and editor, orchestrator chat, review inbox, queue/cost views, and guardrail/credit settings UI.

All workbench parts register through standard Code-OSS contribution points (`registerWorkbenchContribution`, view containers, editor panes) and hang off the single entry point `yoru.contribution.ts` (added in spec 01 task 10).

## Layer rules (`browser`)

- **Allowed runtime APIs:** Standard JavaScript/TypeScript and Web/DOM APIs. No Node.js built-ins and no Electron APIs.
- **Allowed imports (`local/code-layering`):** Only `common` and `browser` modules. Must not import from `node`, `electron-browser`, `electron-utility`, or `electron-main`.
- **Disallowed types (`build/checker/layersChecker.ts`):** Must not reference native-only types (`NativeParsedArgs`, `INativeEnvironmentService`, `AbstractNativeEnvironmentService`, `INativeWindowConfiguration`, `ICommonNativeHostService`, `INativeHostService`, `IMainProcessService`).
- **Type-checked under:** `build/checker/tsconfig.browser.json` and `build/checker/tsconfig.electron-browser.json`.
