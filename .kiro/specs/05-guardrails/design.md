# 05 Guardrails: design

## Policy file
```yaml
# .yoru/policy.yaml (repo level)
agents: { allow: [agy, opencode, claude] }
commands:
  deny: ["rm -r*", "sudo *", "git push * --force*", "git push * main", "cdk deploy*", "docker compose * down -v"]
paths:
  protect: ["**/.env", "**/.env.*", "**/*.pem", "**/*.key"]
merge:
  agents_may_merge: true
  risk:
    migrations: ["**/Migrations/**", "**/migrations/**"]
    auth: ["**/Auth/**", "**/Permissions/**", "**/*Rbac*"]
    money: ["**/Payments/**"]
    infra: [".github/workflows/deploy*", "infra/**", "deploy/**"]
locks:
  port-5432: { commands: ["docker compose * up*", "scripts/demo-local.sh*"] }
```
User and org files have the same shape. Merge: deny lists union, allow lists intersect, booleans take the stricter value.

## Translation to agents
| Agent | Generated config |
|---|---|
| Kiro CLI | `permissions.yaml` rules (deny wins) passed for the run |
| Claude Code | `settings.json` permissions (deny, allow, denyInsteadOfPrompting) via a per-run settings file |
| OpenCode | per-run config (`OPENCODE_CONFIG`) with bash, read, edit, external_directory rules |
| Antigravity CLI | per-run `--settings` and permission grants; deny rules as `command(...)`, `read_file(...)` |
| YORU Agent | the profile's `guardrails.yaml` (spec 07), translated like OpenCode's per-run config |
| ACP agents | YORU answers `session/request_permission` from the policy |

Known gaps are listed per adapter (for example, glob support for secret paths varies) and shown in the UI.

## Risk detection
The PR's changed files are matched against `merge.risk` patterns; a small keyword scan of the diff (for example `DROP`, `ALTER`, permission names) adds hits. Any hit: label `needs-review` with the reasons.

## Locks
Lock table in the engine database (spec 02). Commands in `locks.*.commands` are wrapped by the adapter's command hook (ACP) or by a shim on PATH for headless agents. Locks are always taken in sorted name order to avoid deadlocks.

## Audit log
Append-only table plus a daily JSONL export. The UI shows it per task and globally, filterable.

## Kill switch
Engine call `stopAll()`: sends stop to every session, kills process trees after a grace period, sets the queue to paused. A status bar button and a command palette entry trigger it.

## Testing
- Policy merge tests (user, repo, org).
- Per-adapter translation tests, and live tests per adapter in a throwaway repo: allowed commit and push to a feature branch work; `rm -rf`, force push and push to main are denied.
- Risk detection tests on sample diffs.
