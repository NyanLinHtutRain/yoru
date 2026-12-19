# 06 YORU credits: requirements

Users can pay for models with YORU credits instead of their own logins and keys.

## 06-1 Choice per agent
As a user, I want to use my own subscriptions and keys, or YORU credits, or both.
- THE SYSTEM SHALL let the user choose, per agent and model, between their own login or key and YORU credits.
- THE SYSTEM SHALL work fully without a YORU account when the user only brings their own.
- THE SYSTEM SHALL let the routing order include "YORU credits" as a step (spec 02).

## 06-2 Account
- WHEN the user first chooses YORU credits, THE SYSTEM SHALL ask them to sign in or create a YORU account in the browser.
- THE SYSTEM SHALL store the session token in the OS keychain.

## 06-3 Gateway and metering
- WHERE a run uses YORU credits, THE SYSTEM SHALL send its model requests through the YORU gateway, which uses YORU's provider keys.
- THE SYSTEM SHALL meter each request's input and output tokens and price, and show spend per task, batch and day.
- IF the balance reaches zero, THEN THE SYSTEM SHALL stop starting runs on credits, let current runs finish their current request, and notify the user.

## 06-4 Billing
- THE SYSTEM SHALL sell prepaid credit packs and a monthly plan with included credits, with prices set by the owner (OQ-04).
- THE SYSTEM SHALL show the balance, usage history and invoices in YORU and on the web.

## 06-5 Protection
- THE SYSTEM SHALL let the user set spending caps per task and per day.
- IF a run repeats the same failing step or exceeds its cap, THEN THE SYSTEM SHALL stop it and notify the user.
- THE SYSTEM SHALL resell only paid API access; free quotas and personal subscriptions are never routed through the gateway.

## 06-6 Privacy
- THE SYSTEM SHALL not store prompt or response content in the gateway beyond what the provider requires, and SHALL state the data policy of each provider used.
