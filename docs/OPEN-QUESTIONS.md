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
| OQ-24 | Where does the engine's code live inside this repo (D12 says "a package inside the fork repo"), and where does its data go? | Code in `src/vs/yoru/node/engine/`, importing only `vs/base` and YORU's shared types so it can be split out later. Data in `~/.yoru/engine`. |
| OQ-25 | The engine (phase 1) runs agents and merges before guardrails (spec 05, phase 4) exist. Which rules apply until then? | A fixed built-in rule set: the denials of 05-3 and the risk patterns in spec 05's design. Policy files and UI stay in phase 4. |
| OQ-26 | May the engine merge by itself in a repo the user has just added? | No. The user turns merging on per repo; until then a green PR gets `needs-review`. |
| OQ-27 | Are locks in phase 1 (phase table in DEVELOPMENT.md) or phase 4 (spec 05)? | Named locks and `yoru lock` in phase 1; locks declared in a policy file in phase 4. |
| OQ-28 | Does the merge approval in D20 ("Merge rights for spec 01") also cover spec 02 PRs? | No. Every spec 02 PR waits for the owner until the owner says so. |
| OQ-29 | Who pushes and opens the PR: the agent (spec 02 design, pipeline step 1) or the engine (02-5, and design step 3)? | The engine. The agent only commits. |
