# `src/vs/yoru/node/`

YORU code that runs in plain Node.js, without Electron or the workbench. So far this is only [`engine/`](engine/README.md).

## Layer rules (`node`)

- **Allowed runtime APIs:** Node.js built-ins permitted by `eslint.config.js` (use `vs/base/common/path.js` instead of Node's `path`). No DOM and no Electron APIs.
- **Allowed imports (`local/code-layering`):** `common` and `node` modules only.
- **Type-checked under:** `build/checker/tsconfig.node.json`.
