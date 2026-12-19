# 01 Platform fork: requirements

YORU is a branded Code-OSS fork with every normal IDE feature, the mahogany themes, and a structure that keeps upstream merges small.

## 01-1 Full IDE
As a developer, I want everything a normal VS Code-based IDE offers, so I never need a second IDE.
- THE SYSTEM SHALL provide the Code-OSS editor, Explorer, search, Source Control, terminal, debugger, settings, keybindings, multiple windows and language features of the pinned upstream release.
- THE SYSTEM SHALL install extensions from Open VSX.
- IF an extension is only published on the Microsoft marketplace, THEN THE SYSTEM SHALL let the user install it from a `.vsix` file.

## 01-2 YORU branding
As a user, I want YORU to look like its own product.
- THE SYSTEM SHALL show the name YORU, its icon and its about screen everywhere Code-OSS shows product identity.
- THE SYSTEM SHALL use separate app data and settings folders from VS Code and Kiro, so the three can be installed side by side.

## 01-3 Mahogany themes
As a user, I want YORU's chrome in mahogany while code looks familiar.
- THE SYSTEM SHALL ship YORU Dark (default) and YORU Light, using the tokens in `docs/DESIGN-SYSTEM.md`.
- THE SYSTEM SHALL keep syntax, diff, git decoration, diagnostic and terminal colors at VS Code defaults in both themes.
- WHERE the user picks another theme, THE SYSTEM SHALL keep YORU's own UI readable with that theme's colors.

## 01-4 Import from VS Code and Kiro
- WHEN YORU starts for the first time, THE SYSTEM SHALL offer to import settings, keybindings and extensions from VS Code or Kiro if they are installed.

## 01-5 Upstream merges stay small
As the maintainer, I want to take each new Code-OSS release with little work.
- THE SYSTEM SHALL keep YORU code in `src/vs/yoru/` and `extensions/yoru-*`.
- THE SYSTEM SHALL list every edited upstream file, with its reason, in `docs/DEVELOPMENT.md`.
- WHEN a new upstream release is merged, THE SYSTEM SHALL build and pass YORU's tests before release.

## 01-6 Builds, updates, privacy
- THE SYSTEM SHALL produce signed and notarised macOS (Apple Silicon) builds.
- WHEN a new YORU version is published, THE SYSTEM SHALL offer to update and install it on restart.
- THE SYSTEM SHALL send no telemetry unless the user opts in.
