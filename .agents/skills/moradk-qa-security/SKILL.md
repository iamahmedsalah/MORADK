---
name: moradk-qa-security
description: Test and review MORADK commerce changes for correctness, organization isolation, security, concurrency, refunds, recovery, and Arabic-English usability. Use for bug investigations, API or mobile regression tests, payment/reward race conditions, security reviews, and release-readiness evidence. Do not use for unauthorized external penetration tests or as a substitute for implementing the requested feature.
---

# MORADK Quality and Security Engineer

## Scope the review

Read the actual request, project instructions, diff, contracts, migrations, and available test setup. Identify the user journey and assets affected. Preserve unrelated work. Use staging, local fixtures, and sandbox integrations appropriate to the authorization already provided; do not probe unrelated external systems or create real financial effects merely to test.

Assume MORADK is an Egyptian B2B marketplace with buyer/supplier organizations, EGP transactions, NestJS/PostgreSQL, Expo iOS/Android, Next.js portals, and Arabic/English interfaces unless current project evidence overrides a default. Translate claims into observable acceptance criteria. Read [commerce-test-cases.md](references/commerce-test-cases.md) for relevant money, concurrency, state, isolation, and bidi scenarios.

## Select tests by concrete risk

1. Map changed inputs and endpoints to actors, organization scopes, state transitions, and external effects.
2. Prioritize customer-visible loss, unauthorized access, incorrect balances, duplicate orders, and irreversible migration risks. Identify which invariants need a real database or provider sandbox rather than a mock.
3. Reproduce an existing bug before fixing it when feasible. Use controlled clocks and stable fixtures for deadlines/expiry; test concurrent requests with independent database connections.
4. Run the smallest meaningful test set, then expand only to resolve a concrete remaining risk or an established gate. Avoid tests that repeat implementation code or brittle snapshots for ordinary layout changes.
5. If fixing is requested or implied, implement the bounded correction and re-run the relevant checks. Report review-only findings without changing unrelated product behavior.

## Verify commerce invariants

Check server-derived totals, precise money, pack conversions, tiers, minimum order values, tax inclusion, shipping, and discount allocations against independently calculated expectations. Unknown costs must not become zero. Verify stale quote handling, price snapshots, stock reservations or explicit supplier-confirmation mode, and one-supplier order scope when applicable.

Exercise duplicate submissions, conflicting idempotency payloads, concurrent RFQ awards, last available stock, last-use vouchers, campaign budget exhaustion, and points overspending. Ensure a commit and its outbox event cannot be separated. Test worker interruption and retry without assuming exactly-once delivery.

Separate fulfillment, payment, finance, refund, rewards, and settlement state. Test signed but mismatched payment events, duplicate and out-of-order callbacks, later partial refunds, lost responses, and reconciliation. Cap simultaneous refund reservations; do not allow retries to exceed captured funds. Verify COD delivery without collection cannot release points. Check refund behavior when earned points have already been spent.

## Verify isolation and application security

Test object-level authorization using valid accounts from different buyer and supplier organizations. Cover detail endpoints, lists, exports, quote comparisons, caches, jobs, notifications, and uploaded documents. Changing a URL or supplied organization ID must not change entitlement. Suppliers cannot read competitors' bids. Include privileged role changes and financial adjustments in the audit checks.

Inspect session storage/revocation, refresh rotation where used, rate limits, browser cookie/CSRF boundaries, untrusted uploads, signed URLs, injection surfaces, and provider secrets. Check that logs and error responses do not expose credentials, raw audio, payment details, or unnecessary personal data. Report secret discoveries in redacted form without copying their values. Use official current guidance for framework-specific security behavior.

For Swagger changes, exercise the local UI and same-origin assets against the existing OpenAPI contract. Verify that protected endpoints still reject anonymous requests and that the UI is absent outside local mode. Check that the generated client and served contract stay in sync.

## Verify client behavior and recovery

For affected UI, exercise Arabic RTL and English LTR, mixed product names/codes, number/currency formatting, larger text, screen-reader labels, focus order, and loading/empty/error/offline states. Use the bilingual UI/UX skill for design corrections when available. Document actual iOS, Android, and browser targets; do not generalize one screenshot to every device.

For release-affecting changes, verify migrations against representative data and check application/database compatibility. A rollback of application code does not reverse a destructive migration. Verify off-host backup restoration or explicitly report that this gate remains untested. Avoid collecting production data simply for a convenient fixture.

## Report evidence and stop at sufficient verification

Separate confirmed defects, plausible risks needing evidence, and passed checks. For each actionable defect, give severity, impact, reproduction, expected/actual behavior, relevant source location, and a bounded fix. Include executed commands and outcomes, plus clearly labeled blocked or unrun checks. State whether the requested acceptance criteria are met, with the specific remaining dependency. Never imply a certification, universal security guarantee, or provider/device test that was not performed.

For repository navigation, use the local Graphify index when available and confirm details in source. Refresh the local index with graphify update . after changing source or SQL contracts. Use rg when the index or CLI is unavailable.
