# 01 Platform fork: tasks (phase 0)

Status: approved by the owner; work in progress.

Scope: phase 0 only. Phase 6 work (01-4 import from VS Code and Kiro, signing and notarising, auto-update, Windows and Linux) gets its own tasks when phase 6 starts.

How to read this file:
- One top-level task is one branch (`<type>/<short-name>`) and one PR. Conventional Commits, no AI trailers.
- `depends:` lists task numbers that must be merged first. `_Requirements_` points to `requirements.md`.
- Every task that edits an upstream file adds a row to the register in `docs/DEVELOPMENT.md` in the same PR.
- Tasks that change behaviour update the docs in the same PR.
- Merging: each PR merges only when the owner says so. Tasks 2 and 19 need a merge commit, not a squash (OQ-20).

Defaults used until the owner answers (see `docs/OPEN-QUESTIONS.md`): repo `NyanLinHtutRain/yoru` (D17); OQ-17 bundle id `com.yoru.ide`, protocol `yoru`; OQ-18 pin 1.150.0 and rehearse with 1.151.0; OQ-19 remove `defaultChatAgent`; OQ-20 merge commits for tasks 2 and 19.

## Coverage
| Requirement | Phase 0 tasks | Later |
|---|---|---|
| 01-1 Full IDE | 2, 3, 6, 17 | |
| 01-2 Branding | 5, 8 | |
| 01-3 Mahogany themes | 12, 13, 14, 15 | |
| 01-4 Import from VS Code and Kiro | | phase 6 |
| 01-5 Small upstream merges | 2, 4, 9, 10, 11, 19 | |
| 01-6 Builds, updates, privacy | 7, 16, 18 (unsigned build, telemetry off) | phase 6 (signing, notarising, update) |

## Tasks

- [x] 1. Baseline the repository
  - Branch `docs/baseline`. Commit the existing docs, specs and rules as the first commit, and push to the GitHub remote the owner creates.
  - This is the one commit that lands on `main` without a PR, because a PR needs a base. Needs the owner's OK.
  - Add a `.gitignore` for the docs stage (OS files, editor files); the upstream one arrives in task 2.
  - Verify: `git log` shows one commit; the remote's `main` matches.
  - depends: none (repo decided in D17)
  - _Requirements: 01-5_

- [x] 2. Import Code-OSS at the pinned tag
  - Branch `chore/import-code-oss`.
  - Add `microsoft/vscode` as remote `upstream-src`. Create branch `upstream` at the pinned tag (OQ-18), with full history, and push it. `upstream` is never edited by hand.
  - Merge `upstream` into the baseline with `--allow-unrelated-histories`. Keep YORU's `README.md` and `AGENTS.md` at the root (upstream also has both); register both in `docs/DEVELOPMENT.md`. Keep upstream's `LICENSE.txt` and `ThirdPartyNotices.txt` untouched.
  - Record in `docs/DEVELOPMENT.md`: pinned tag, Node version from `.nvmrc`, remote names, the monthly merge rhythm, and the rule that these PRs use a merge commit.
  - Verify: `git diff <tag> upstream` is empty; `main` differs from `upstream` only by YORU's docs, specs and the two registered files.
  - depends: 1
  - _Requirements: 01-1, 01-5_

- [x] 3. Prove the unmodified baseline builds and runs
  - Branch `docs/dev-setup`.
  - Install the Node version from `.nvmrc` with nvm and the package manager upstream pins (pnpm, per its `package.json`), install dependencies, compile, and launch with `scripts/code.sh`. Change no code.
  - Write the exact commands, times and the macOS prerequisites (Xcode Command Line Tools, Python) into `docs/DEVELOPMENT.md`.
  - Verify: Code-OSS opens a folder and a file on this Mac.
  - depends: 2
  - _Requirements: 01-1_

- [x] 4. Add YORU's CI and quiet the upstream workflows
  - Branch `ci/yoru-checks`.
  - New `.github/workflows/yoru-ci.yml` on a macOS Apple Silicon runner: dependency install (pnpm), compile, lint, layers check, hygiene. It adds no edits to upstream files.
  - Upstream workflows were already disabled with `gh workflow disable` during task 2 (no file edits, so upstream merges stay clean), and the Dependabot config was deleted; check that no new upstream workflow is active and list any in `docs/DEVELOPMENT.md`.
  - Make the YORU check required on `main`.
  - Verify: the PR shows the check running and passing.
  - depends: 3
  - _Requirements: 01-5_

- [ ] 5. Rename the product to YORU in `product.json`
  - Branch `feat/product-identity`.
  - Set `nameShort` and `nameLong` to YORU, `applicationName` to `yoru`, `dataFolderName` to `.yoru`, `sharedDataFolderName` to `.yoru-shared`, the server and tunnel names, `urlProtocol`, `darwinBundleIdentifier` (OQ-17), `reportIssueUrl`, and the Windows and Linux identity keys so they cannot collide with VS Code or Kiro.
  - Register `product.json` in `docs/DEVELOPMENT.md`.
  - Verify with a dev launch: window title, About dialog and menus say YORU; settings and extensions land in YORU's own folders; YORU runs next to VS Code.
  - depends: 4, OQ-17 answered
  - _Requirements: 01-2_

- [ ] 6. Use Open VSX as the extension gallery
  - Branch `feat/open-vsx-gallery`.
  - Set `extensionsGallery` to the Open VSX endpoints, from Open VSX's public documentation.
  - Check that the built-in extensions the build downloads (for example the JavaScript debugger) still come from their open sources and that their licenses allow shipping; record the result in `docs/DEVELOPMENT.md`.
  - Verify: search for and install one extension from the Extensions view; install another from a `.vsix` file.
  - depends: 5
  - _Requirements: 01-1_

- [ ] 7. Turn telemetry off and remove Microsoft services
  - Branch `feat/privacy-defaults`.
  - Default `telemetry.telemetryLevel` to off through `configurationDefaults` in `product.json`. Remove `defaultChatAgent` (OQ-19) and any other Microsoft or GitHub service entries that reach the network.
  - Verify: start YORU through a logging proxy and confirm no request goes to a Microsoft telemetry or Copilot host in the first five minutes; describe the method in `docs/DEVELOPMENT.md`.
  - depends: 5, OQ-19 answered
  - _Requirements: 01-6_

- [ ] 8. Placeholder icon and leftover "Code - OSS" text
  - Branch `feat/branding-assets`.
  - Generate a placeholder mahogany icon for macOS (the real logo is OQ-02) and replace the app icon and about-screen image. Register each replaced upstream resource.
  - Search the sources and resources for user-visible "Code - OSS", "VS Code" and Microsoft links; fix the ones product configuration can fix and list the rest in `docs/DEVELOPMENT.md`.
  - Verify: Dock, About and window menu show YORU and the new icon.
  - depends: 5
  - _Requirements: 01-2_

- [ ] 9. Create the YORU folder skeleton
  - Branch `chore/yoru-skeleton`.
  - Create `src/vs/yoru/common`, `browser` and `electron-main`, and `extensions/yoru-theme` as an empty extension shell. Each folder gets a short README with its purpose and the layer rules that apply to it.
  - `extensions/yoru-specs` is not created now; it arrives with spec 04, because the build expects every extension folder to be complete.
  - Verify: compile, lint and layers check pass.
  - depends: 4
  - _Requirements: 01-5_

- [ ] 10. One entry point and the first test
  - Branch `feat/yoru-entry-point`.
  - Add `src/vs/yoru/browser/yoru.contribution.ts`, a workbench contribution that does nothing visible yet, and one import line for it in the workbench main file. All later YORU workbench code hangs off this file.
  - Add the lint and layering rules YORU's folders need, if upstream's checks require them.
  - Add a first unit test under `src/vs/yoru/` and run it with upstream's test runner.
  - Register every upstream file edited.
  - Verify: the contribution loads at startup (checked in the dev launch); the test passes in CI.
  - depends: 9
  - _Requirements: 01-5_

- [ ] 11. Check the upstream-edits register automatically
  - Branch `test/upstream-register-check`.
  - A node test under `src/vs/yoru/` lists files that differ between `main` and the `upstream` branch outside `src/vs/yoru/`, `extensions/yoru-*` and YORU docs, and fails when one is missing from the register in `docs/DEVELOPMENT.md`, or the register lists a file that is unchanged.
  - Run it in CI.
  - Verify: it passes now, and fails on a throwaway edit to an upstream file.
  - depends: 10
  - _Requirements: 01-5_

- [ ] 12. Register YORU's colour ids
  - Branch `feat/yoru-colors`.
  - In `src/vs/yoru/common/`, register with `registerColor` the chrome tokens from `docs/DESIGN-SYSTEM.md` (`yoru.brand`, `yoru.brandStrong`, `yoru.frame`, `yoru.surface`, `yoru.onBrand`, `yoru.focus`) and the agent state colours (running, waiting for CI, fixing, needs review, merged, failed, queued), with defaults for dark, light, high contrast dark and high contrast light, so YORU's own UI stays readable under any theme (01-3).
  - `docs/DESIGN-SYSTEM.md` gives hex values for the chrome tokens only. Hex values for the state colours are proposals, marked as such there, until a designer finalises them (OQ-02).
  - Verify: unit test that every id has all four defaults and that no id reuses a diff, git or diagnostic colour value.
  - depends: 10
  - _Requirements: 01-3_

- [ ] 13. YORU Dark theme
  - Branch `feat/theme-yoru-dark`.
  - In `extensions/yoru-theme`: `package.json` contributing the theme, and `themes/yoru-dark.json` that includes VS Code's Dark Modern and overrides only chrome keys (title bar, activity bar, status bar, buttons, focus, tabs, progress) plus YORU's colour ids, using the Dark tokens.
  - Add a table to `docs/DESIGN-SYSTEM.md` showing which theme key gets which token.
  - Verify: dev launch with the theme selected; screenshots of key surfaces attached to the PR.
  - depends: 12
  - _Requirements: 01-3_

- [ ] 14. YORU Light theme
  - Branch `feat/theme-yoru-light`.
  - `themes/yoru-light.json` including Light Modern, same key mapping with the Light tokens.
  - Verify: dev launch with the theme selected; screenshots attached.
  - depends: 13
  - _Requirements: 01-3_

- [ ] 15. Make YORU Dark the default and lock the standard colours
  - Branch `feat/theme-default-and-test`.
  - Set `workbench.colorTheme` to YORU Dark through `configurationDefaults` in `product.json`.
  - Add a node test that resolves both themes with their includes and fails if any syntax, semantic, diff, git, diagnostic, terminal or selection colour differs from Dark Modern or Light Modern, or if a theme overrides a key outside the allowed chrome list.
  - Run it in CI.
  - Verify: passes; fails when a diff colour is changed on purpose.
  - depends: 13, 14, 7
  - _Requirements: 01-3_

  - [ ]* 15.1 Automated screenshots of key surfaces in both themes
    - Needs the smoke harness from task 17, so do it after that task if wanted.

- [ ] 16. macOS Apple Silicon build
  - Branch `build/macos-arm64`.
  - Run the upstream gulp task for darwin arm64, producing `YORU.app` with the YORU product configuration, themes and icon. Locally this is ad-hoc signed; Developer ID signing and notarising are phase 6.
  - Record the command, build time and output path in `docs/DEVELOPMENT.md`.
  - Verify: `codesign --verify` passes; the app launches from Finder; About shows YORU and the pinned version; the built-in extensions include YORU Dark and Light.
  - depends: 6, 7, 8, 15
  - _Requirements: 01-6_

- [ ] 17. Smoke test
  - Branch `test/smoke`.
  - Using upstream's automation library (open source, MIT), write a smoke test against the built app, in YORU's own folder: launch; open a folder; open a file; open the terminal and run a command; install one Open VSX extension (a small, stable, open-licensed one, named in the PR).
  - Document the one command that runs it.
  - Verify: passes locally on this Mac; fails if the terminal step is broken on purpose.
  - depends: 16
  - _Requirements: 01-1_

  - [ ]* 17.1 Add an install-from-`.vsix` step

- [ ] 18. Run build and smoke test in CI
  - Branch `ci/build-and-smoke`.
  - Add a workflow job on a macOS Apple Silicon runner that builds the app and runs the smoke test, uploading logs and screenshots when it fails. Run it on pull requests that touch product, theme or YORU code, and on a nightly schedule.
  - Verify: a green run on a PR; a red run on a deliberately broken branch.
  - depends: 17, 4
  - _Requirements: 01-5, 01-6_

- [ ] 19. Upstream-merge rehearsal and the final register
  - Branch `chore/upstream-merge-rehearsal`.
  - Follow the routine in `design.md`: move `upstream` to the next stable tag (default OQ-18: 1.151.0), merge it into a branch off `main`, resolve conflicts, then build and run the YORU tests and the smoke test.
  - Write what happened into `docs/DEVELOPMENT.md`: time spent, every conflict and how it was resolved, the routine as numbered steps, and the register completed and checked by task 11.
  - Verify: build, YORU tests and the smoke test pass on the merged result.
  - depends: 18, 11
  - _Requirements: 01-5_
