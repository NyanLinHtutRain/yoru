# Open questions

Answered by the owner, not by agents. If a task depends on an open question, implement the documented default and note it in the PR.

| ID | Question | Default until decided |
|---|---|---|
| OQ-01 | Is the name YORU free to use (trademark, domain, app stores)? | Check before any public release |
| OQ-02 | Final mahogany palette and logo: who designs them? | Placeholder logo and the proposed tokens in DESIGN-SYSTEM.md (D11); a designer finalises later |
| OQ-04 | Pricing: credit pack sizes, monthly plan, markup on model prices | Decide before phase 5 (owner: later) |
| OQ-05 | Which model providers back YORU credits first, and do their terms allow resale through a gateway? | Check terms before phase 5 (owner: later) |
| OQ-10 | Telemetry: none, opt-in, or opt-out? | Off by default (owner: later) |
| OQ-12 | Does OpenCode's license allow bundling it in a paid YORU, and which notices are needed? | Check before bundling (owner: later) |
| OQ-14 | Default model for YORU Agent on YORU credits | Decide with OQ-04 and OQ-05 (owner: later) |
| OQ-11 | Single-agent mode: which agent is the default for chat in the current workspace? | The first connected agent in the cost order (owner: later) |
| OQ-22 | The built-in Chat view still appears in the YORU app (task 16 found it) although `defaultChatAgent` is removed and `chat.disableAIFeatures` is on. Hide it with a setting, remove the contribution (an upstream edit), or keep it hidden until spec 04's chat exists? | Leave it; it makes no network calls without a model. Revisit in spec 04. |
| OQ-23 | Built YORU apps do not ship Microsoft's closed-source `@vscode/vsce-sign` binary, so Code-OSS's default `extensions.verifySignature: true` blocks installing signed Open VSX extensions (`Signature verification was not executed`). Keep `extensions.verifySignature: false` as YORU's default in `product.json`, or adopt an open-source Open VSX signature verifier later? | Default `extensions.verifySignature` to `false` in `product.json` (users can still opt in); revisit if an open-source Open VSX verifier becomes available. |
| OQ-31 | Spec 05's pattern `**/.env.*` also matches templates without secrets, such as `.env.example`. Agents can then not read or change them, and a push that adds or changes one is refused. Allow `.env.example`, `.env.sample` and `.env.template`? | They count as secret files, as the pattern says. |
| OQ-32 | An agent can change the address of `origin` in its worktree's repo, and the engine would then push to the new address. Compare it with `repos.remote` before each push, and refuse if it differs? | Yes: task 15 of spec 02, which makes the first real push, adds the check. |
| OQ-33 | When a task fails or is stopped without a PR, the tasks that wait for it are stopped too (02-1). If the user then retries or resumes it, should those start waiting again by themselves? | No: the user retries each of them. |
| OQ-34 | A task that failed or was stopped keeps its worktree, so that it can be retried or resumed. If it has no PR, nothing ever gives the worktree back (02-2 names only merged and closed PRs). When should that happen? | Never by itself. |
| OQ-30 | The state drawing in spec 02's design lacks moves that approved tasks need: retry and resume (failed or stopped -> waiting; added in task 8), quota used up during a run (running or fixing -> queued; task 13), a person merges the PR early (waiting_ci, fixing, failed or stopped -> merged; task 16), a new commit on the PR (merging or needs_review -> waiting_ci; tasks 16 and 18), and no checks or a failure the branch did not cause (waiting_ci -> needs_review; tasks 16 and 17). Add them? | Only the drawn moves exist. Each task named here adds its own moves to the drawing, the code and the tests in its PR. |
