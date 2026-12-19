# 05 Guardrails: requirements

One policy for every agent: what they may run, read and merge, plus locks, an audit log and a kill switch.

## 05-1 One policy
As a user, I want to write my rules once and have every agent follow them.
- THE SYSTEM SHALL read policy from three levels: user, repo (`.yoru/policy.yaml`), and org (later), where the stricter rule wins.
- THE SYSTEM SHALL let the policy set: allowed agents and models, allowed and denied commands, readable and writable paths, protected secret files, network rules, and merge rules.
- WHEN an agent run starts, THE SYSTEM SHALL generate that agent's own permission configuration from the policy, for that run only.
- IF an agent does not support a rule natively, THEN THE SYSTEM SHALL enforce it through ACP permission requests where available, and SHALL warn the user which rules are not enforced.

## 05-2 Never wait silently
- WHILE a task runs unattended, THE SYSTEM SHALL answer every agent permission request from the policy (allow or deny), never leave it waiting.
- WHEN a request is denied, THE SYSTEM SHALL record it in the audit log and show it in the cell's activity stream.

## 05-3 Defaults
- THE SYSTEM SHALL deny by default: recursive deletes, `sudo`, force pushes, pushes to the default branch, history rewrites, deploy and infrastructure commands, migrations against non-local databases, publishing packages, and reading or writing `.env`, key and credential files.

## 05-4 Merge policy
- THE SYSTEM SHALL let the policy choose, per repo, whether agents may merge at all.
- WHERE agents may merge, THE SYSTEM SHALL require every required check to pass on the exact head commit.
- IF a PR touches database migrations, auth or permissions, payments or money, deploy or infra config, or deletes data, THEN THE SYSTEM SHALL label it `needs-review` and SHALL NOT merge it.
- THE SYSTEM SHALL let the policy define these risk areas by path patterns and keywords per repo.

## 05-5 Locks
- THE SYSTEM SHALL provide named locks for shared local resources (ports, dev databases, reset scripts) declared in the repo or user policy.
- WHEN a run needs a declared resource, THE SYSTEM SHALL make it wait until the lock is free.
- IF a lock's holder process is gone, THEN THE SYSTEM SHALL release the lock.

## 05-6 Audit and kill switch
- THE SYSTEM SHALL record every command, file write, network call (where visible), permission decision, merge and credit spend with time, task and agent.
- WHEN the user presses the kill switch, THE SYSTEM SHALL stop every running agent within five seconds and pause the queue.
