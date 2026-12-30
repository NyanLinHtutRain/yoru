# Development

Build stage, starting with phase 0. Commands are added here as the code that needs them lands.

## Repositories
| Repo | What |
|---|---|
| `yoru` (this repo) | Docs, specs, the Code-OSS fork, and the engine in `src/vs/yoru/node/engine/` (D12, D21) |
| `yoru-cloud` (planned) | Accounts, billing, model gateway (phase 5) |

## Fork strategy
- Base: Code-OSS (`microsoft/vscode`, MIT). Pin a release, then merge each new upstream release on a fixed rhythm (monthly).
- YORU code lives in `src/vs/yoru/` and `extensions/yoru-*`. Upstream files are touched only where a hook is unavoidable, and every such edit is listed in a table here, so merges stay predictable.
- Product configuration (`product.json`): name, icons, Open VSX as the extension gallery, telemetry off by default.
- Pinned base: Code-OSS tag **1.151.0** (the 1.150.0 base plus the merge rehearsal of spec 01 task 19). Node version: from `.nvmrc` (24.22.3). Upstream's package manager is pnpm (see its `package.json`); task 3 records the exact install and build commands.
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
- **Gallery:** `product.json` sets `extensionsGallery` to the Eclipse Open VSX endpoints (`serviceUrl`, `itemUrl`, `resourceUrlTemplate`, `extensionUrlTemplate`) and adds `https://open-vsx.org` to `linkProtectionTrustedDomains`, taken from the [Eclipse Open VSX wiki](https://github.com/eclipse-openvsx/openvsx/wiki/Using-Open-VSX-in-VS-Code). Extensions not published on Open VSX can still be installed from a local `.vsix` file. `product.json` also defaults `"extensions.verifySignature": false` (honored in the shared process by `src/vs/platform/extensionManagement/node/extensionManagementService.ts`), because Code-OSS does not bundle Microsoft's closed-source `@vscode/vsce-sign` binary and signed Open VSX extensions would otherwise fail verification in built apps (see OQ-23).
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
- Microsoft/GitHub network service entries in `product.json` (`defaultChatAgent`, `voiceWsUrl`, `webviewContentExternalBaseUrlTemplate`, `trustedExtensionAuthAccess`, `agentsTelemetryAppName`, and `GitHub.copilot-chat` in `builtInExtensionsEnabledWithAutoUpdates`) were removed or cleared in spec 01 task 7 (see "Privacy defaults and network verification" below).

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

## Privacy defaults and network verification
Checked on 2026-12-23 on Code-OSS 1.150.0 (spec 01 task 7, D19).

### Configuration
- `product.json` sets `configurationDefaults` with `"telemetry.telemetryLevel": "off"` (telemetry off by default; users can still opt in via user settings) and `"chat.disableAIFeatures": true` (disables upstream's built-in GitHub Copilot AI features and prevents upstream's `AgentHost` from spawning `codex` or querying GitHub auth on startup, since YORU provides its own chat in spec 04).
- `src/vs/platform/configuration/common/configurationRegistry.ts` registers `product.configurationDefaults` (with `donotCache: true`) when the configuration registry initializes, so product defaults take effect across every process (`electron-main`, renderer, shared process, CLI, and server).
- `product.json` removes `defaultChatAgent` (D19), `voiceWsUrl`, `webviewContentExternalBaseUrlTemplate`, `trustedExtensionAuthAccess`, and `agentsTelemetryAppName`, and clears `builtInExtensionsEnabledWithAutoUpdates` to `[]`.
- Six upstream call sites that assumed `product.defaultChatAgent` was always present (`onboardingVariationA.ts`, `defaultAccount.ts`, `chatEntitlementService.ts`, `extensionGalleryService.ts`, `abstractExtensionManagementService.ts`, and `extensionsWorkbenchService.ts`) are guarded so YORU boots cleanly and searching/uninstalling extensions works without `defaultChatAgent`.
- Automated regression test: `pnpm run test-node --run out/vs/yoru/test/node/privacyDefaults.test.js`.

### Logging-proxy verification method
To confirm no outbound request goes to a Microsoft telemetry or Copilot host on startup:
1. Start a local logging HTTP/HTTPS `CONNECT` proxy on `127.0.0.1:18899` that records every `CONNECT` target and HTTP request URL with timestamps (and resolves the local client PID/command via `lsof -nP -iTCP:<client_port>`).
2. Launch YORU against fresh throwaway profile directories with both env vars and Electron's proxy flag pointing at the proxy:
   ```sh
   VSCODE_SKIP_PRELAUNCH=1 \
   HTTP_PROXY=http://127.0.0.1:18899 HTTPS_PROXY=http://127.0.0.1:18899 \
   http_proxy=http://127.0.0.1:18899 https_proxy=http://127.0.0.1:18899 \
   NO_PROXY=127.0.0.1,localhost no_proxy=127.0.0.1,localhost \
   ./scripts/code.sh --proxy-server=http://127.0.0.1:18899 \
     --user-data-dir /tmp/yoru-privacy-test/user \
     --extensions-dir /tmp/yoru-privacy-test/ext \
     --log info /tmp/yoru-privacy-test/workspace /tmp/yoru-privacy-test/workspace/hello.ts
   ```
3. Keep YORU running for at least 5 minutes (310 s), sampling `lsof -a -p <pids> -i -P -n` every 15 seconds across `YORU.app` and child runtimes to catch any non-loopback socket that might bypass the proxy.
4. Quit YORU and inspect the proxy log, the `lsof` samples, and the telemetry log files (`telemetry.log`, `agentHostTelemetry.log`, `extHostTelemetry.log`) under `/tmp/yoru-privacy-test/user/logs/`.

Result on 2026-12-23 (310 s window, 21 `lsof` samples): **0** proxied HTTP/HTTPS requests, **0** non-loopback sockets, and **0** bytes in `telemetry.log`, `agentHostTelemetry.log`, `extHostTelemetry.log`, and `network-shared.log`. (An earlier 15 s probe before adding `"chat.disableAIFeatures": true` verified the proxy captures outbound traffic by catching `CONNECT github.com:443` from `git-remote-https https://github.com/openai/plugins.git` spawned by upstream `AgentHost`'s bundled Codex server.)

## CI and repository settings
- `.github/workflows/yoru-ci.yml` ("YORU CI", job `checks`) runs on pull requests to `main`, on pushes to `main` and on demand, on a Linux runner (`ubuntu-latest`, free because the repo is public). It was on a macOS runner first, but GitHub often could not provide one ("job was not acquired by Runner of type hosted"), which left empty red runs. The macOS app build and smoke test live in a separate workflow (`.github/workflows/yoru-build.yml`, below). `yoru-ci.yml` runs: type check of the build scripts, hygiene and oxlint (only files changed since the PR base on pull requests), `core-ci-pr` (compile), the layers check, the `vscode.d.ts` check, the unit-test type check, the define-class-fields check, and YORU's unit tests (`pnpm run test-node --runGlob 'vs/yoru/test/**/*.test.js'`, after shallow-fetching `origin/upstream` for the upstream-edits register check). `checks` is the required status check on `main`. A pull request that changes only `docs/`, `.kiro/`, `README.md`, `AGENTS.md` or `LICENSE-YORU.txt` skips the long steps and still reports success; pushes to `main` and manual runs always run everything and are never cancelled by a newer run. The job sets `GITHUB_TOKEN` for every step, because the compile step downloads built-in extensions from the GitHub API and fails with HTTP 403 (rate limit) without it. Measured on GitHub's 3-core runner: about 19 minutes (install 3.5, compile 8, layers 2.5, define-class-fields 5). The first version ran the steps in parallel and did not finish in 46 minutes.
- `.github/workflows/yoru-build.yml` ("YORU macOS Build and Smoke", job `macOS arm64 build and smoke`) is separate from `yoru-ci.yml` and is NOT a required status check on `main`, so GitHub macOS runner shortages cannot block merges. It runs on `macos-latest` (Apple Silicon arm64, `timeout-minutes: 60`) on pull requests touching `product.json`, `extensions/yoru-*/**`, `src/vs/yoru/**`, `build/**`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.nvmrc`, `resources/darwin/**`, or `.github/workflows/yoru-build.yml`, on a nightly schedule (`0 3 * * *` UTC), and via `workflow_dispatch`. It passes `GITHUB_TOKEN`, builds `YORU.app` with `NODE_OPTIONS=--max-old-space-size=5120 pnpm run gulp vscode-darwin-arm64`, ad-hoc signs and verifies the app, runs `node src/vs/yoru/test/node/smoke/yoruSmoke.ts` (`timeout-minutes: 15`), and uploads `.build/logs/yoru-smoke` (logs, Playwright traces, failure screenshots, and crash dumps) as an artifact when the job fails.
- Upstream's own workflows are disabled (see the fork strategy above). Both YORU workflows reuse upstream's `.github/actions/setup-pnpm` action without editing it.
- Repository settings (not stored in files): public, MIT; secret scanning and push protection on; `main` needs a pull request (no approvals needed), blocks force pushes and deletion, and requires the `checks` status; `upstream` blocks force pushes and deletion; merged branches delete themselves.

## Build the macOS app (Apple Silicon)
Checked on 2026-12-24 (spec 01 task 16). Run it from a checkout that has run `pnpm install`, with nothing else heavy running; this Mac has 8 GB of RAM.

```sh
NODE_OPTIONS=--max-old-space-size=5120 pnpm run gulp vscode-darwin-arm64   # about 2 minutes
codesign --force --deep --sign - ../VSCode-darwin-arm64/YORU.app           # local ad-hoc signature
```
- Output: `YORU.app` (1.3 GB) in `VSCode-darwin-arm64/`, one folder above the checkout (`../VSCode-darwin-arm64`). It is not minified; `vscode-darwin-arm64-min` makes the release build and is for phase 6.
- `build/lib/git.ts` resolves git worktree `.git` pointer files (`gitdir:` and `commondir`) so packaged apps built from a worktree still record `commit` in `product.json` and load ASAR-packaged modules such as `@xterm/xterm`.
- Without `NODE_OPTIONS` the esbuild step died with "JavaScript heap out of memory": upstream's `gulp` script raises the heap limit for itself but not for the child process that bundles the sources.
- The packaged app needs a valid signature on Apple Silicon; `codesign --verify --deep --strict` fails until the second command has run. Developer ID signing and notarising are phase 6 and need the owner's Apple account.
- Checked in the output: name `YORU`, bundle id `com.yoru.ide`, version 1.150.0, URL scheme `yoru`, `configurationDefaults` (telemetry off, YORU Dark), Open VSX gallery, built-in extensions `yoru-theme`, `theme-defaults` and the JavaScript debugger. The app launched, opened a folder and a file, and showed the mahogany theme and the placeholder icon.
- Known gap: the packaged app still shows a Chat view ("Build with Agent") in the secondary side bar, although task 7 removed `defaultChatAgent` and set `chat.disableAIFeatures`. It sends nothing without a model, but OQ-19 decided to remove it. Tracked in `docs/OPEN-QUESTIONS.md` (OQ-22).

## Run the engine
The app does not start the engine yet (spec 02 task 22), and the `yoru engine` commands come with task 9. Until then, start it by hand. It stays in the foreground; Ctrl+C stops it.

From source, after `pnpm run compile` or `pnpm run transpile-client`:
```sh
VSCODE_DEV=1 VSCODE_ESM_ENTRYPOINT=vs/yoru/node/engine/engineMain VSCODE_HANDLES_UNCAUGHT_ERRORS=true node out/bootstrap-fork.js
```
From the built app:
```sh
ELECTRON_RUN_AS_NODE=1 VSCODE_ESM_ENTRYPOINT=vs/yoru/node/engine/engineMain VSCODE_HANDLES_UNCAUGHT_ERRORS=true \
  ../VSCode-darwin-arm64/YORU.app/Contents/MacOS/YORU ../VSCode-darwin-arm64/YORU.app/Contents/Resources/app/out/bootstrap-fork.js
```
- Set `ELECTRON_RUN_AS_NODE` only for the app. With plain Node it switches on Electron-only module loading and the start fails with `No such built-in module: node:original-fs`.
- Add `--data-dir <absolute path>` to keep a test run away from `~/.yoru`. Files, exit codes and the import rule are in `src/vs/yoru/node/engine/README.md`.
- Tests: `pnpm run test-node --runGlob 'vs/yoru/test/node/engine/*.test.js'` (about 30 seconds; needs `out/`).

## Smoke test
Checked on 2026-12-24 (spec 01 tasks 17 and 17.1) against the ad-hoc signed macOS Apple Silicon build. Build and sign `YORU.app` first (above), then run with Node 24.22.3:

```sh
node src/vs/yoru/test/node/smoke/yoruSmoke.ts
```
- The runner lives in `src/vs/yoru/test/node/smoke/yoruSmoke.ts`, uses upstream's MIT-licensed `test/automation` driver (compiling `test/automation` automatically when missing or stale), and runs directly under Node 24 without needing `out/` compiled.
- What it verifies against the built app using throwaway `--user-data-dir` and `--extensions-dir` folders: launches `YORU.app`, opens a folder and verifies it in Explorer, opens `hello.ts` and verifies its contents in the editor, opens the integrated terminal and runs a command, installs `editorconfig.editorconfig` (MIT) from Open VSX (confirming the publisher trust prompt and checking `extensions.json` on disk), and installs a throwaway MIT `.vsix` fixture via `Extensions: Install from VSIX...` (verifying both `extensions.json` and Command Palette registration).
- Options: `--build <path>` (or `YORU_SMOKE_BUILD`, defaults to `../VSCode-darwin-arm64/YORU.app`), `--logs-dir <path>` (or `YORU_SMOKE_LOGS_DIR`, defaults to `.build/logs/yoru-smoke`), `--verbose`, and `--keep-temp`.
- On failure, Playwright traces and screenshots are saved under the logs directory, and `YORU.app` is always quit in `finally` (and on `SIGINT`/`SIGTERM`).
- The `.vsix` install step (17.1) is optional. The file picker is slow on shared CI runners, so the step runs twice at most. If both attempts fail, the run prints `WARNING: optional step install-vsix-extension failed twice` and still exits 0 (`ALL REQUIRED CHECKS PASSED`). The other five steps are required and fail the run as before. This stops the nightly macOS job from sending a failure email for a flaky optional step.
- The nightly job can still fail when GitHub has no macOS runner ("The job was not acquired by Runner of type hosted"); no step runs then, and the failure says nothing about the code.

## Upstream merge routine
Rehearsed on 2026-12-24 by merging Code-OSS 1.151.0 into YORU, which was on 1.150.0 (spec 01 task 19). Do the same for every new upstream release.

1. **Fetch the tag.** `git fetch --no-tags upstream-src refs/tags/<tag>:refs/tags/<tag>`.
2. **Move `upstream` to it.** Microsoft cuts each release from its own branch, so the old tag is not an ancestor of the new one (1.150.0 is not an ancestor of 1.151.0), and force pushes to `upstream` are blocked. Add one commit whose tree is exactly the new tag and whose parents are the old `upstream` tip and the tag: `new=$(git commit-tree <tag>^{tree} -p upstream -p <tag> -m "upstream: Code-OSS <tag>")`, then `git update-ref refs/heads/upstream $new` and `git push origin upstream` (a fast-forward). Check `git diff --quiet upstream <tag>`.
3. **Merge into a branch off `main`.** `git checkout -b chore/upstream-<tag> origin/main`, then `git merge --no-ff --no-commit origin/upstream`. Resolve conflicts, keeping YORU's side for the register files below. 1.151.0 merged with 0 conflicts (1,845 files changed upstream, none of our 25 edited upstream files collided).
4. **Verify locally, one step at a time** (this Mac has 8 GB): `pnpm install --frozen-lockfile` (56 s), `pnpm -C build run typecheck` (2 s), `pnpm run core-ci-pr` (87 s), `pnpm run valid-layers-check` (31 s), YORU unit tests (3 s; they include the register check), `NODE_OPTIONS=--max-old-space-size=5120 pnpm run gulp vscode-darwin-arm64` (112 s), ad-hoc `codesign`, and the smoke test (40 s). All passed on 1.151.0. The build downloaded the built-in extensions from Open VSX and the checksums matched, including the new js-debug 1.151.0 from upstream's `product.json`.
5. **Open the PR and merge it with a merge commit** (never squash or rebase; see the rule above). The required `checks` run on the PR.
6. **After the merge,** run `gh workflow list --all` and disable every new upstream workflow, and delete `.github/dependabot.yml` again if upstream changed it.

Known conflict spots, from the register: `README.md`, `AGENTS.md` (keep ours), `.gitignore` (upstream's file plus our block), `.github/dependabot.yml` (keep deleted), and the files that carry YORU edits (`product.json` and the files listed in the register). The first smoke run on 1.151.0 timed out once on the optional `.vsix` step; the second run passed all six steps, so treat that step as occasionally flaky.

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
| `product.json` | YORU product identity (names, app/data folders, server/tunnel names, bundle/desktop/Windows IDs, URL protocol, issues URL, `licenseUrl` / `serverLicenseUrl`), Open VSX `extensionsGallery` and `linkProtectionTrustedDomains`, `configurationDefaults` (`telemetry.telemetryLevel: "off"`, `chat.disableAIFeatures: true`, `workbench.colorTheme: "YORU Dark"`, `extensions.verifySignature: false`), removal of `defaultChatAgent` (D19) and Microsoft/Copilot network service entries (`voiceWsUrl`, `webviewContentExternalBaseUrlTemplate`, `trustedExtensionAuthAccess`, `agentsTelemetryAppName`, and `GitHub.copilot-chat` from `builtInExtensionsEnabledWithAutoUpdates`). Keep YORU's fields on upstream merges while taking upstream's structural additions. | 0 |
| `build/hygiene.ts` | Allow `extensionsGallery` in `product.json` when all non-empty URLs point to Open VSX (`https://open-vsx.org/`), while still rejecting other gallery hosts; require YORU's MIT copyright header (D18) on files under `src/vs/yoru/` and `extensions/yoru-*/`. Keep both checks on upstream merges. | 0 |
| `build/lib/git.ts` | Resolve git worktree `.git` pointer files (`gitdir:` and `commondir`) in `getVersion()` so packaged builds from git worktrees populate `commit` in `product.json` and load ASAR modules (such as `@xterm/xterm`). Keep this worktree resolution on upstream merges unless upstream adds it. | 0 |
| `build/next/index.ts` | One entry point, `vs/yoru/node/engine/engineMain`, so the packaged app contains the engine process. Keep this line in `desktopEntryPoints` on upstream merges. | 1 |
| `resources/darwin/code.icns` | Replaced upstream binary with generated placeholder mahogany `Y` macOS app icon (colours from `docs/DESIGN-SYSTEM.md`; final logo is OQ-02). Drives Dock, Finder, native macOS About dialog, and DMG icon. Keep ours on upstream merges. | 0 |
| `src/vs/workbench/browser/media/code-icon.svg` | Replaced upstream Code-OSS SVG with generated placeholder mahogany `Y` SVG for in-workbench surfaces (Welcome tab, banners, update tooltip, custom titlebar). Keep ours on upstream merges. | 0 |
| `src/vs/workbench/workbench.common.main.ts` | Single import line for `../yoru/browser/yoru.contribution.js`, the workbench entry point off which all YORU workbench code hangs. Keep this import on upstream merges. | 0 |
| `eslint.config.js` | Allow `src/vs/workbench/workbench.common.main.ts` to import `vs/yoru/browser/yoru.contribution.js`, add `local/code-import-patterns` layer rules for `src/vs/yoru/~` and, before it, stricter ones for the engine (`src/vs/yoru/common/engine/**`, `src/vs/yoru/node/engine/**`; D21), and require YORU's MIT copyright header (D18) on files under `src/vs/yoru/` and `extensions/yoru-*/`. Keep these blocks on upstream merges. | 0 |
| `src/vs/base/common/product.ts` | Add optional `configurationDefaults` property to `IProductConfiguration` so `product.json` can declare default setting overrides. Keep this field on upstream merges. | 0 |
| `src/vs/platform/configuration/common/configurationRegistry.ts` | Register `product.configurationDefaults` (with `donotCache: true`) when `configurationRegistry` initializes so product defaults apply in every process (main, renderer, shared process, CLI, server). Keep this block on upstream merges. | 0 |
| `src/vs/platform/extensionManagement/common/abstractExtensionManagementService.ts` | Guard `this.productService.defaultChatAgent` before reading `extensionId` when uninstalling extensions, so removing `defaultChatAgent` from `product.json` (D19) does not throw. Keep this guard on upstream merges. | 0 |
| `src/vs/platform/extensionManagement/common/extensionGalleryService.ts` | Guard `this.productService.defaultChatAgent` before reading `extensionId` / `chatExtensionId` during gallery queries and deprecation mapping, so Open VSX queries work without `defaultChatAgent` (D19). Keep these guards on upstream merges. | 0 |
| `src/vs/platform/extensionManagement/node/extensionManagementService.ts` | Fall back to `productService.configurationDefaults['extensions.verifySignature']` when reading `extensions.verifySignature` in the shared process (where workbench-only configuration schemas are not registered), so built apps install signed Open VSX extensions without Microsoft's closed-source `@vscode/vsce-sign` binary (OQ-23). Keep this fallback on upstream merges. | 0 |
| `src/vs/workbench/contrib/extensions/browser/extensionsWorkbenchService.ts` | Guard `this.productService.defaultChatAgent` before reading `extensionId` when uninstalling extensions in the workbench (D19). Keep this guard on upstream merges. | 0 |
| `src/vs/workbench/contrib/welcomeOnboarding/browser/onboardingVariationA.ts` | Remove top-level `assertDefined(product.defaultChatAgent)` and return early from `show()` when `defaultChatAgent` is absent, so the workbench loads cleanly without `defaultChatAgent` (D19). Keep this guard on upstream merges. | 0 |
| `src/vs/workbench/services/accounts/browser/defaultAccount.ts` | Handle absent `productService.defaultChatAgent` (D19) by opening `initBarrier` immediately in `DefaultAccountService` and skipping `DefaultAccountProvider` registration, preventing startup crashes and Copilot entitlement lookups. Keep these guards on upstream merges. | 0 |
| `src/vs/workbench/services/chat/common/chatEntitlementService.ts` | Set `ChatEntitlementContextKeys.Setup.hidden` to `true` when `productService.defaultChatAgent` is absent (D19), hiding Copilot setup and status-bar UI that assumes `defaultChatAgent` is defined. Keep this line on upstream merges. | 0 |
