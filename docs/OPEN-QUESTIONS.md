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
| OQ-15 | Spec 07 depends on spec 05 but is built right after the engine, while 05 is phase 4. Pull 05's policy merge and OpenCode translation forward, or something else? | Pull only those two pieces of 05 forward into phase 1b; the rest of 05 stays in phase 4 (owner replied "blahblah": not an answer, default stays) |
| OQ-17 | Bundle identifier, URL protocol and issue URL for `product.json` | `com.yoru.ide`, `yoru`, and `https://github.com/NyanLinHtutRain/yoru/issues` |
| OQ-18 | Which stable tag is pinned? 1.151.0 is the newest, so there is no newer release to rehearse the upstream merge on. | Pin 1.150.0, then rehearse by merging 1.151.0 (a real monthly merge). YORU ends phase 0 on 1.151.0. |
| OQ-19 | Code-OSS 1.151.0 ships a built-in Chat view driven by `defaultChatAgent` in `product.json` (GitHub Copilot). Keep, hide or remove it? | Remove `defaultChatAgent`, because YORU has its own chat (spec 04) |
| OQ-20 | PRs that import or merge upstream history (tasks 2 and 19 of spec 01) must be merged with a merge commit; squash loses the upstream ancestry and every later merge conflicts again. The global rule says squash. OK to use a merge commit for those PRs only? | Merge commit for those PRs only; squash for all others |
| OQ-21 | Which open-source license for YORU (MIT like Code-OSS, Apache-2.0, other), and does it cover the cloud gateway and billing code too? | MIT for the fork, as Code-OSS; decide before the first public push |
