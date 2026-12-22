# Development

Build stage, starting with phase 0. Commands are added here as the code that needs them lands.

## Repositories (planned)
| Repo | What |
|---|---|
| `yoru` (this repo) | Docs and specs now; later the fork itself |
| `yoru-engine` | The local engine service (may live in the fork as a package instead; see OPEN-QUESTIONS) |
| `yoru-cloud` | Accounts, billing, model gateway (phase 5) |

## Fork strategy
- Base: Code-OSS (`microsoft/vscode`, MIT). Pin a release, then merge each new upstream release on a fixed rhythm (monthly).
- YORU code lives in `src/vs/yoru/` and `extensions/yoru-*`. Upstream files are touched only where a hook is unavoidable, and every such edit is listed in a table here, so merges stay predictable.
- Product configuration (`product.json`): name, icons, Open VSX as the extension gallery, telemetry off by default.
- Pinned base: Code-OSS tag **1.150.0** (OQ-18 default). The 1.151.0 merge is the rehearsal in spec 01 task 19. Node version: from `.nvmrc` (24.22.3). Upstream's package manager is pnpm (see its `package.json`); task 3 records the exact install and build commands.
- Remotes: `origin` is `NyanLinHtutRain/yoru` (private). `upstream-src` is `https://github.com/microsoft/vscode.git`.
- Branches: `upstream` holds the pristine upstream tag and is never edited by hand; it moves forward only to a newer upstream tag. `main` is YORU. Each upstream release is merged from `upstream` into a branch off `main`.
- **Merge commits only** for PRs that import or merge `upstream` (not squash, not rebase). Squashing drops the upstream ancestry and every later merge conflicts again. Every other PR is squashed.
- Upstream's GitHub Actions workflows ask for Microsoft's own runner pool (`vscode-large-runners-*`), which this repo does not have, so their runs queue forever. They are disabled with `gh workflow disable` (a repo setting, no file edits). On 2026-12-19 every upstream workflow was disabled (the first five before the import merged, the rest right after: chat-lib, chat performance, CSS scan, issue triage, milestone assignment, the `pr-*` ones, rulesets). Each upstream merge can add workflows: after a merge, run `gh workflow list --all` and disable any new upstream one. YORU's own CI arrives in spec 01 task 4.
- Keep upstream's `LICENSE.txt` and `ThirdPartyNotices.txt` untouched.
- Upstream files at the repo root that agents may pick up: `.mcp.json` (an MCP server for upstream's component tests) and `.agents/` (upstream's skills). YORU's `AGENTS.md` replaces upstream's `AGENTS.md`. Decide what to do with the rest when YORU Agent is built.
- Reference: the open-source Void editor, a Code-OSS fork, for build setup and product configuration (study only, under its license).

## Building YORU with agents
YORU is built with the workflow it productises:
- specs first, approved by the owner, phase by phase;
- one task per worktree and branch, started through the orchestration scripts;
- quick local checks, an independent review, PR, CI, and the merge rules from the global AGENTS.md.

## Build and run from source (macOS, Apple Silicon)
Checked on 2026-12-20 on an unmodified Code-OSS 1.150.0 (spec 01 task 3).

Prerequisites: Xcode Command Line Tools (`xcode-select --install`), Python 3 (3.9.6 was enough), Node 24.22.3 from `.nvmrc`, and pnpm 12.16.0, which upstream pins in `package.json` and which Corepack downloads on first use.

```sh
nvm install 24.22.3 && nvm use 24.22.3
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0   # without it the first pnpm call waits for a prompt
corepack enable
pnpm install            # about 1.5 minutes
pnpm run compile        # about 3 minutes
./scripts/code.sh       # first run downloads Electron and the built-in extensions
```
- Do not use `npm`; upstream's preinstall script refuses it.
- To keep a test run away from your own VS Code or YORU settings, add `--user-data-dir <dir> --extensions-dir <dir>` to `./scripts/code.sh`, for example under `/tmp`.
- Disk: `node_modules` 3.0 GB, `out` 670 MB, `.build` 307 MB; about 5.4 GB for the whole checkout.
- `pnpm run compile` also compiles `extensions/copilot`, the GitHub Copilot Chat extension that ships in upstream's tree. It creates `.claude/` symlinks inside the checkout only (ignored by git); it does not touch `~/.claude`.
- What a stock launch shows: the Explorer, editor, a Copilot Chat panel with "Sign In" (see OQ-19), and about three harmless `agentHost` errors in the terminal output.
- Result: the unmodified build opened a folder and a file. Nothing was edited to make it work.

## Extension gallery and built-in extensions
- **Gallery:** `product.json` sets `extensionsGallery` to the Eclipse Open VSX endpoints (`serviceUrl`, `itemUrl`, `resourceUrlTemplate`, `extensionUrlTemplate`) and adds `https://open-vsx.org` to `linkProtectionTrustedDomains`, taken from the [Eclipse Open VSX wiki](https://github.com/eclipse-openvsx/openvsx/wiki/Using-Open-VSX-in-VS-Code). Extensions not published on Open VSX can still be installed from a local `.vsix` file.
- **Built-in extensions downloaded at build time** (`builtInExtensions` in `product.json`, audited on Code-OSS 1.150.0 on 2026-12-22):
  | Extension | Version | Upstream repository | Licence | Shipping allowed |
  |---|---|---|---|---|
  | `ms-vscode.js-debug-companion` | `1.1.3` | `https://github.com/microsoft/vscode-js-debug-companion` | MIT (repo & VSIX `LICENSE.txt`) | Yes (MIT) |
  | `ms-vscode.js-debug` | `1.140.1` | `https://github.com/microsoft/vscode-js-debug` | MIT (repo & VSIX `LICENSE.txt`) | Yes (MIT) |
  | `ms-vscode.vscode-js-profile-table` | `1.0.11` | `https://github.com/microsoft/vscode-js-profile-visualizer` | MIT (repo `LICENSE` & VSIX `package.json`) | Yes (MIT) |
- Because `extensionsGallery.serviceUrl` is set in `product.json`, `build/lib/builtInExtensions.ts` downloads these three VSIXs from Open VSX (instead of GitHub Releases) and verifies each download against its pinned `sha256` in `product.json`. All three pinned versions match Open VSX byte-for-byte. On future upstream merges, verify any bumped built-in extension version is published on Open VSX with the matching SHA-256 and retains an open-source licence that permits redistribution.

## Branding assets and leftover upstream references
Audited on Code-OSS 1.150.0 on 2026-12-22 (spec 01 task 8).

### Placeholder icons (until OQ-02 is finalized)
- `resources/darwin/code.icns`: generated placeholder macOS app icon (rounded mahogany tile `#C04000` to `#8E2E12` with plain letter `Y` in `#FFF4EE`, from `docs/DESIGN-SYSTEM.md`, packed with Apple `iconutil` at all standard 16 px to 1024 px `.iconset` resolutions). On macOS this single bundle icon drives the Dock, Finder, App Switcher, DMG volume icon, and the native **About YORU** dialog (`NSAlert` via Electron `dialog.showMessageBox`).
- `src/vs/workbench/browser/media/code-icon.svg`: matching placeholder SVG for in-workbench surfaces (Welcome / Getting Started tab icon, banners, update tooltip, and custom titlebar).
- Not replaced yet (kept untouched to minimize upstream binary diffs): non-macOS icons (`resources/win32/*`, `resources/linux/code.png`, `resources/server/*`), macOS document-type icons (`resources/darwin/*.icns` other than `code.icns`), and the empty-editor watermark SVGs (`src/vs/workbench/browser/parts/editor/media/letterpress-*.svg`). Revisit when the final logo (OQ-02) and Windows/Linux builds (phase 6) arrive.

### Fixed via `product.json`
- `licenseUrl` and `serverLicenseUrl` (used by **Help -> View License**) now point to `https://github.com/NyanLinHtutRain/yoru/blob/main/LICENSE-YORU.txt` (D18). `licenseFileName` stays `LICENSE.txt` so upstream's MIT license and `ThirdPartyNotices.txt` remain packaged in builds.
- Other Help menu links (`documentationUrl`, `requestFeatureUrl`, `privacyStatementUrl`, `releaseNotesUrl`, `tipsAndTricksUrl`, `introductoryVideosUrl`, `youTubeUrl`, `newsletterSignupUrl`, `keyboardShortcutsUrl*`) remain unset in `product.json`, so Code-OSS omits those menu entries automatically.
- `onboardingKeymaps` keeps `"label": "VS Code"` because it names the default VS Code keymap alongside Sublime Text, IntelliJ, Vim, Eclipse, and Notepad++.
- Remaining Microsoft/GitHub network service entries in `product.json` (`defaultChatAgent`, `voiceWsUrl`, `webviewContentExternalBaseUrlTemplate`, `trustedExtensionAuthAccess`, `builtInExtensionsEnabledWithAutoUpdates`) are owned by spec 01 task 7.

### Remaining upstream references (left untouched for now)
To keep upstream merges small, hardcoded upstream strings and documentation links outside `product.json` were inventoried rather than patched:
- **Leftover `"Code - OSS"` strings:**
  - `src/vs/platform/product/common/product.ts` (`nameShort` / `nameLong` fallback `'Code - OSS Dev'`, used only when no `product.json` is loaded)
  - `resources/server/manifest.json` (`"name": "Code - OSS"`) and `resources/win32/VisualElementsManifest.xml` (`ShortDisplayName="Code - OSS"`): non-macOS targets (phase 6)
  - `cli/build.rs`, `cli/src/constants.rs`: Rust CLI fallbacks when build env vars are unset
  - `extensions/terminal-suggest/src/completions/code.ts`: shell completion descriptions referencing Code - OSS
  - `scripts/code.sh` (WSL dev block) and `.vscode/launch.json`: dev-only launch paths
- **macOS packaging metadata in `build/`** (revisit in task 16 / phase 6):
  - `build/lib/electron.ts`: `companyName: 'Microsoft Corporation'`, `copyright: 'Copyright (C) 2026 Microsoft. All rights reserved'`, `darwinHelpBookFolder` / `darwinHelpBookName: 'VS Code HelpBook'`, and `'VS Code workspace file'` document type label
  - `build/darwin/create-dmg.ts`: DMG window title (`'VS Code'`)
  - `build/darwin/sign.ts`: macOS privacy usage description strings (`'An application in Visual Studio Code wants to use ...'`)
  - Non-macOS packaging files: `resources/linux/*`, `build/win32/code.iss`, `build/win32/i18n/*.isl`
- **Hardcoded `"VS Code"` / `"Visual Studio Code"` localized UI strings (~350 strings across ~155 files in `src/vs/`):**
  - Largest concentrations are in upstream chat/Copilot and agent-host code (`src/vs/workbench/contrib/chat/`, `src/vs/platform/agentHost/`, `src/vs/workbench/contrib/sessions/`, `src/vs/sessions/`), which YORU's own chat/orchestrator replaces in specs 03-04.
  - Welcome/Getting Started and Onboarding copy (`src/vs/workbench/contrib/welcomeGettingStarted/`, `src/vs/workbench/contrib/welcomeOnboarding/`, `src/vs/workbench/contrib/welcomeWalkthrough/`).
  - Core workbench settings descriptions, extension compatibility/restart errors, terminal, tasks, testing, MCP, issue reporter, and update prompts (`src/vs/platform/extensionManagement/`, `src/vs/workbench/contrib/extensions/`, `src/vs/workbench/contrib/terminal/`, `src/vs/workbench/contrib/tasks/`, `src/vs/workbench/contrib/issue/`, `src/vs/workbench/contrib/update/`).
- **Hardcoded Microsoft / VS Code documentation links (~228 runtime links in `src/vs/workbench/` and `src/vs/platform/`):**
  - Documentation and "Learn more" links pointing to `aka.ms`, `code.visualstudio.com`, `go.microsoft.com`, and `github.com/microsoft/vscode` across chat/Copilot (`contrib/chat`), Welcome/walkthroughs (`contrib/welcomeGettingStarted`, `contrib/welcomeWalkthrough`), settings descriptions (`platform/request`, `contrib/files`, `contrib/terminal`, `contrib/tasks`, `contrib/workspace`, `contrib/extensions`, `platform/telemetry`), and the extension-host loopback page (`src/vs/workbench/api/node/loopbackServer.ts`).

## CI and repository settings
- `.github/workflows/yoru-ci.yml` ("YORU CI", job `checks`) runs on pull requests to `main`, on pushes to `main` and on demand, on a Linux runner (`ubuntu-latest`, free because the repo is public). It was on a macOS runner first, but GitHub often could not provide one ("job was not acquired by Runner of type hosted"), which left empty red runs. The macOS app build and smoke test (tasks 16 to 18) will use a macOS runner on a schedule or on demand. It runs: type check of the build scripts, hygiene and oxlint (only files changed since the PR base on pull requests), `core-ci-pr` (compile), the layers check, the `vscode.d.ts` check, the unit-test type check, the define-class-fields check, and YORU's unit tests (`pnpm run test-node --runGlob 'vs/yoru/test/**/*.test.js'`, after shallow-fetching `origin/upstream` for the upstream-edits register check). `checks` is the required status check on `main`. A pull request that changes only `docs/`, `.kiro/`, `README.md`, `AGENTS.md` or `LICENSE-YORU.txt` skips the long steps and still reports success; pushes to `main` and manual runs always run everything and are never cancelled by a newer run. The job sets `GITHUB_TOKEN` for every step, because the compile step downloads built-in extensions from the GitHub API and fails with HTTP 403 (rate limit) without it. Measured on GitHub's 3-core runner: about 19 minutes (install 3.5, compile 8, layers 2.5, define-class-fields 5). The first version ran the steps in parallel and did not finish in 46 minutes.
- Upstream's own workflows are disabled (see the fork strategy above). It reuses upstream's `.github/actions/setup-pnpm` action without editing it.
- Repository settings (not stored in files): public, MIT; secret scanning and push protection on; `main` needs a pull request (no approvals needed), blocks force pushes and deletion, and requires the `checks` status; `upstream` blocks force pushes and deletion; merged branches delete themselves.

## Platforms
macOS (Apple Silicon) first. Windows and Linux after the beta.

## Phases
| Phase | Scope | Spec |
|---|---|---|
| 0 | Fork, rename, theme, build and upstream-merge rehearsal | 01 |
| 1 | Engine: queue, worktrees, adapters, CI loop, merge rules, locks, limits, summaries | 02 |
| 1b | YORU Agent: bundled OpenCode, harness profiles, `yoru` adapter (right after the engine) | 07 |
| 2 | Agents grid and Agent workspace pane | 03 |
| 3 | Specs and orchestrator, review inbox | 04 |
| 4 | Guardrails and policy UI, audit log, kill switch | 05 |
| 5 | YORU credits: accounts, gateway, billing | 06 |
| 5b | Harness learning loop (v1) | 07 |
| 6 | Release: Windows and Linux, auto-update, signing, docs, beta | 01 |

## Upstream edits register
Checked automatically in CI by `src/vs/yoru/test/node/upstreamEditsRegister.test.ts` (`pnpm run test-node --run out/vs/yoru/test/node/upstreamEditsRegister.test.js`). Every file differing from `origin/upstream` outside YORU-owned new files (`src/vs/yoru/`, `extensions/yoru-*/`, `docs/`, `.kiro/`, `LICENSE-YORU.txt`, `.github/workflows/yoru-*.yml`) must appear in the table below, and every listed file must still differ from `origin/upstream`.

| Upstream file | Why | Phase |
|---|---|---|
| `README.md` | YORU's own README replaces upstream's. Upstream's version stays in the `upstream` branch. Expect a conflict on every upstream merge; keep ours. | 0 |
| `AGENTS.md` | YORU's agent rules replace upstream's contributor guide. Keep ours on every merge. | 0 |
| `.github/dependabot.yml` | Deleted. GitHub cannot disable "Dependabot Updates" as a workflow; the config file is the only switch, and it opened dozens of dependency update runs on this repo. Re-delete after every upstream merge (expect a modify/delete conflict). | 0 |
| `.gitignore` | Upstream's file plus a YORU block at the end (`.env`, `.env.*`, `*.pem`, `*.key`, `.idea/`, `*.swp`). Re-append the block if a merge drops it. | 0 |
| `product.json` | YORU product identity (names, app/data folders, server/tunnel names, bundle/desktop/Windows IDs, URL protocol, issues URL, `licenseUrl` / `serverLicenseUrl`), Open VSX `extensionsGallery` and `linkProtectionTrustedDomains` (later privacy defaults and theme default). Keep YORU's fields on upstream merges while taking upstream's structural additions. | 0 |
| `build/hygiene.ts` | Allow `extensionsGallery` in `product.json` when all non-empty URLs point to Open VSX (`https://open-vsx.org/`), while still rejecting other gallery hosts; require YORU's MIT copyright header (D18) on files under `src/vs/yoru/` and `extensions/yoru-*/`. Keep both checks on upstream merges. | 0 |
| `resources/darwin/code.icns` | Replaced upstream binary with generated placeholder mahogany `Y` macOS app icon (colours from `docs/DESIGN-SYSTEM.md`; final logo is OQ-02). Drives Dock, Finder, native macOS About dialog, and DMG icon. Keep ours on upstream merges. | 0 |
| `src/vs/workbench/browser/media/code-icon.svg` | Replaced upstream Code-OSS SVG with generated placeholder mahogany `Y` SVG for in-workbench surfaces (Welcome tab, banners, update tooltip, custom titlebar). Keep ours on upstream merges. | 0 |
| `src/vs/workbench/workbench.common.main.ts` | Single import line for `../yoru/browser/yoru.contribution.js`, the workbench entry point off which all YORU workbench code hangs. Keep this import on upstream merges. | 0 |
| `eslint.config.js` | Allow `src/vs/workbench/workbench.common.main.ts` to import `vs/yoru/browser/yoru.contribution.js`, add `local/code-import-patterns` layer rules for `src/vs/yoru/~`, and require YORU's MIT copyright header (D18) on files under `src/vs/yoru/` and `extensions/yoru-*/`. Keep these blocks on upstream merges. | 0 |
