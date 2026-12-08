# MORADK risk-based acceptance cases

Use only cases relevant to the change. These fixtures are proposed tests, not observations about the application. Adapt states and currencies to the actual contract while preserving the invariant.

## Authorization and visibility

- Create buyers A/B and suppliers X/Y. A's valid token must not read B's order by ID, filter, export, or cache key. X cannot alter Y's offer or shipment.
- An invited RFQ supplier can read the request and its own quote, but cannot retrieve competitors' price lines through comparison endpoints or attachments.
- A staff member lacking refund or rewards-adjustment permission must fail even when calling the endpoint directly. Changing membership must revoke or re-evaluate cached entitlements.

## Independent money expectations

- Request 240 identical units: offer X has 24 units/pack at EGP 480 plus EGP 200 shipping; offer Y has 12 units/pack at EGP 246 with zero shipping. With equivalent included tax and no discounts, totals are EGP 5,000 and EGP 4,920. Check the chosen quantity tier and MOQ separately.
- For tax-inclusive prices, tax must not be added twice. Recompute a partial refund from original allocations, not today's campaign rules or product price.
- Captured amount 10,000 minor units, successful refunds 6,000, and pending refund reservations 3,000 leave only 1,000 reservable. Reject a concurrent new refund of 2,000. Reconcile unknown outcomes before releasing a pending reservation.

## Concurrency and time

- Submit one checkout twice using the same key and body: one order and stable response. Same key with changed body: explicit conflict.
- In exact-stock mode, two independent buyers requesting seven units when ten remain cannot both receive seven guaranteed units.
- With 100 available points, two concurrent reservations of 80 cannot both succeed. Duplicate release must not credit another 80.
- With campaign budget 500 minor units and two concurrent eligible discounts of 400, at most one reservation succeeds.
- Competing RFQ award requests create one winner/order. Test the exact expiry boundary in UTC and its Cairo display; do not use wall-clock sleeps as a substitute for clock control.

## Provider events and workers

Test incorrect signature, correct signature with wrong merchant/amount/currency, replay, delayed earlier status, later refund, two distinct partial refunds, timeout after provider success, and worker restart after an external effect. Confirm durable receipts and retry-safe business effects.

Preserve valid late updates for the same provider transaction. A generic 'seen transaction ID' filter must not swallow all refund events. A late successful payment after quote/stock expiry needs an observable reconciliation outcome.

## Rewards and finance

COD delivered but uncollected: no paid status or spendable earned points. Approved credit facility without executed order purchase: no paid status. Refunded financed purchase: reconcile the lender liability rather than issue unrelated cash and leave installments unchanged.

For already-spent earned points, exercise the documented negative/recovery balance policy. Restore redeemed points and reverse earned points consistently, including expiry and rounding. Verify campaign changes do not rewrite historical allocations.

## Bilingual and accessibility fixtures

Use original logical text such as `مياه Nestlé 1.5 L - SKU AB-123`, `01012345678`, `EGP 1,250.50`, and a long English product name inside Arabic UI. Verify order and isolation without reversing characters or mirroring logos. Check Arabic and English layouts, font scaling, keyboard/focus, error labels, and app restarts during language changes.

## Primary references

- OWASP object-level authorization: https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/
- PostgreSQL isolation: https://www.postgresql.org/docs/current/transaction-iso.html
- Paymob payment confirmation: https://developers.paymob.com/paymob-docs/integration-paths/apis
- React Native I18nManager: https://reactnative.dev/docs/i18nmanager

Use framework/provider documentation for the project's exact version and protocol. These sources inform checks; they do not prove this application passes them.
