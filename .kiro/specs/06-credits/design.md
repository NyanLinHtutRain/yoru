# 06 YORU credits: design

## Pieces
- **YORU cloud** (separate repo `yoru-cloud`): accounts, billing, gateway, admin.
- **Gateway**: an OpenAI-compatible and Anthropic-compatible HTTPS endpoint. Agents that accept a custom base URL and key (OpenCode, Claude Code, others) point to it with a per-user YORU token. Candidate base: LiteLLM proxy, or our own thin proxy.
- **Billing**: Stripe Checkout for credit packs and subscriptions; Stripe webhooks update the balance ledger.

## Flow
1. User chooses YORU credits for an agent in Settings.
2. Engine fetches a short-lived gateway token for the signed-in user.
3. The adapter starts the agent with the gateway base URL and token (environment or per-run config).
4. The gateway checks balance and caps, forwards to the provider with YORU's key, meters usage from the provider's response, writes a ledger entry, and returns the response.

## Ledger
Append-only entries: credit purchase, usage debit, refund, adjustment. Balance = sum. Prices per model in a price table with a markup column; changes are versioned.

## Limits
- Per user: balance, daily cap, per-task cap (sent as a header from the engine and enforced by the gateway).
- Loop detection in the engine: same tool call and error repeated more than N times, or tokens per minute above a threshold.

## Not routed through the gateway
Antigravity's free quota, Claude Pro or Max logins, and any user key. The adapter keeps those direct.

## Security
- Provider keys only in the gateway's secret store.
- User gateway tokens are scoped, short-lived, and revocable.
- No prompt or response bodies stored by default; metadata only (model, tokens, price, task id).

## Open items
OQ-04 pricing, OQ-05 provider terms. Phase 5 does not start until both are decided.

## Testing
- Ledger and cap tests.
- Gateway contract tests against a fake provider.
- End to end with a sandbox Stripe account.
