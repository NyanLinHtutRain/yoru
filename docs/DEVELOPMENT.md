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

## CI and repository settings
- `.github/workflows/yoru-ci.yml` ("YORU CI", job `checks`) runs on pull requests to `main`, on pushes to `main` and on demand, on a macOS Apple Silicon runner (free because the repo is public). It runs: type check of the build scripts, hygiene and oxlint (only files changed since the PR base on pull requests), `core-ci-pr` (compile), the layers check, the define-class-fields check, the `vscode.d.ts` check and the unit-test type check. `checks` is the required status check on `main`. A pull request that changes only `docs/`, `.kiro/`, `README.md`, `AGENTS.md` or `LICENSE-YORU.txt` skips the long steps and still reports success; pushes to `main` and manual runs always run everything and are never cancelled by a newer run. The job sets `GITHUB_TOKEN` for every step, because the compile step downloads built-in extensions from the GitHub API and fails with HTTP 403 (rate limit) without it. Measured on GitHub's 3-core runner: about 19 minutes (install 3.5, compile 8, layers 2.5, define-class-fields 5). The first version ran the steps in parallel and did not finish in 46 minutes.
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
| Upstream file | Why | Phase |
|---|---|---|
| `README.md` | YORU's own README replaces upstream's. Upstream's version stays in the `upstream` branch. Expect a conflict on every upstream merge; keep ours. | 0 |
| `AGENTS.md` | YORU's agent rules replace upstream's contributor guide. Keep ours on every merge. | 0 |
| `.github/dependabot.yml` | Deleted. GitHub cannot disable "Dependabot Updates" as a workflow; the config file is the only switch, and it opened dozens of dependency update runs on this repo. Re-delete after every upstream merge (expect a modify/delete conflict). | 0 |
| `.gitignore` | Upstream's file plus a YORU block at the end (`.env`, `.env.*`, `*.pem`, `*.key`, `.idea/`, `*.swp`). Re-append the block if a merge drops it. | 0 |
| `product.json` | YORU product identity (names, app/data folders, server/tunnel names, bundle/desktop/Windows IDs, URL protocol, issues URL), Open VSX `extensionsGallery` and `linkProtectionTrustedDomains` (later privacy defaults and theme default). Keep YORU's fields on upstream merges while taking upstream's structural additions. | 0 |
| `build/hygiene.ts` | Allow `extensionsGallery` in `product.json` when all non-empty URLs point to Open VSX (`https://open-vsx.org/`), while still rejecting other gallery hosts. Keep this check on upstream merges. | 0 |
