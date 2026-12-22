# `extensions/yoru-theme/`

Built-in theme extension for YORU. Holds the mahogany **YORU Dark** and **YORU Light** color themes (added in spec 01 tasks 13 and 14), inheriting VS Code's Dark Modern and Light Modern while overriding only YORU chrome keys and YORU color IDs defined in `docs/DESIGN-SYSTEM.md`. Syntax, diff, git decoration, diagnostic, and terminal colors remain at VS Code defaults.

## Extension and layer rules

- **Declarative built-in extension:** Contains only extension manifest metadata (`package.json`, `package.nls.json`) and theme JSON files. No runtime JavaScript/TypeScript entry point (`main` or `browser`), no production npm dependencies, and no imports from `src/vs/`.
- **Build integration:** Automatically discovered and packaged as a non-native local extension via `extensions/*/package.json` in `build/lib/extensions.ts` (using `@vscode/vsce` file listing).
- **Hygiene:** `package.nls.json` must use tab indentation to satisfy `build/hygiene.ts`.
