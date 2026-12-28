# `src/vs/yoru/common/`

Shared, environment-agnostic YORU code: domain types, YORU color token registrations (`registerColor`), and, in `engine/`, the JSON-RPC protocol between the YORU engine and its clients. Files in `engine/` import only `vs/base` (D21).

## Layer rules (`common`)

- **Allowed runtime APIs:** Standard JavaScript/TypeScript only. No DOM/Web APIs, no Node.js built-ins, and no Electron APIs.
- **Allowed imports (`local/code-layering`):** Only `common` modules (`*/common/**`). Must not import from `browser`, `node`, `electron-browser`, `electron-utility`, or `electron-main`.
- **Disallowed types (`build/checker/layersChecker.ts`):** Must not reference native-only types (`NativeParsedArgs`, `INativeEnvironmentService`, `AbstractNativeEnvironmentService`, `INativeWindowConfiguration`, `ICommonNativeHostService`, `INativeHostService`, `IMainProcessService`).
- **Type-checked across all layers:** Files here are included in every target-environment tsconfig under `build/checker/` (`browser`, `worker`, `node`, `electron-browser`, `electron-main`, `electron-utility`).
