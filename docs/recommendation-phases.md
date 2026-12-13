# Hybrid recommendation rollout by phase

This review maps the supplied hybrid recommendation ADR and backend checklist to the existing MORADK implementation and the original Wholesale Marketplace roadmap. Existing integrations retain their routes and payloads. The hybrid changes are additive until clients and checkout have an agreed migration path. [Architecture decision](adr/0002-hybrid-recommendation-architecture.md) · [Sprint tracker](backend-sprints.md)

| Phase | Verified implementation or current gap | Follow-through |
| --- | --- | --- |
| 0 · Decisions | Local EGP, COD, supplier-confirmed availability, per-offer tax basis and a single-supplier cart are recorded. Hybrid strategies and Phase 8 MVP scope are added in ADR 0002. | Confirm launch area, multi-order rules, allocation weights and true quantity commitments. |
| 1–2 · Foundation and data | pnpm, Turbo, NestJS, PostgreSQL typed SQL, versioned migrations, generated Swagger/client and synthetic seed fixtures are implemented. The dev watcher runs the checks locally. | Keep SQL migrations and exact integer arithmetic. Prisma and Redis are proposals in the source roadmap, with no migration required for the additive hybrid API. Confirm the remote CI and staging pipeline separately. |
| 3 · Identity | Organization-scoped roles, approval and Argon2id work. Session rotation, pending approval, recovery and deletion have local coverage. | Deployed providers, native checks and the broader status/localization contract remain open. |
| 4 · Business setup | Shared organization profile and address APIs cover the buyer and supplier journeys. | Confirm document storage and warehouse operations before creating their routes. |
| 5 · Catalog | Canonical products, variants, aliases, barcode matching and moderation are implemented. | Confirm translation-field requirements and cross-product reconciliation rules. |
| 6 · Offers and delivery | Active offers, pack sizes, tiers, MOQ, supplier subtotal minimum, zone coverage, shipping fees and freshness are enforced. | Quantity-level stock and hourly SLA inputs require a business source. |
| 7 · Comparison and ranking | The buyer comparison tab displays strategy snapshots and records explicit feedback. The API supports opt-in versioned weighting and Python TOPSIS on the same cost and delivery criteria in shadow mode. | Verify strategy selections and expiry on phones. Confirm release weights and evaluate representative baskets before selecting the default. |
| 8 · Optimization | The loopback Python service is implemented for ranking. Current availability is supplier-confirmed. | Confirm quantities, split policy and solver objective before implementing OR-Tools. NestJS will revalidate allocations and recalculate prices. |
| 9 · Orders | Single-supplier quote revalidation, COD order placement, idempotency and immutable snapshots are live. | Confirm checkout grouping and partial fulfillment before enabling a split result to create orders. |
| 10–11 · Operations | Approval, audit, outbox and in-app notifications are live. | Pilot operations and external mail delivery still need staging evidence. |
| 12 · Voice | The buyer catalog records bounded audio, supports editable text, surfaces ambiguous matches and requires explicit offer and pack confirmation. | Verify both phone platforms and evaluate transcription on representative Egyptian Arabic recordings. |
| 13–14 · Learning | Data readiness and an offline time-split popularity baseline are implemented. | Use eligible real orders before training and evaluating the flagged modules. |
| 15 · Release | Every published operation has local success and response-schema coverage. Protected routes have access checks. The release smoke compares the full contract, and the pilot load command measures health, sign-in capabilities and catalog reads. | Provision Live Test and repeat the smoke and load checks on its HTTPS origin. Verify providers, devices, representative commerce traffic and off-host restoration. |

The attached examples use cursor pagination, a global localized error body and Alexandria fixtures. The running app uses offset pagination, stable error codes with request IDs in headers, and Dokki/Giza fixtures. Route aliases or breaking response changes need a client migration. Pilot geography is a release decision.

## Phase 7 local acceptance

| Check | Status | Evidence |
| --- | --- | --- |
| Eligibility and exact packs | Pass | The basket candidate query reuses the active/approved supplier, zone, pack, freshness, MOQ and subtotal checks. PostgreSQL fixtures exercise price parity and unavailable offers. |
| Objectives | Pass | Lowest delivered total and shortest configured delivery days select different suppliers in the same fixture. Ties preserve delivered cost and supplier ID ordering. The unit test verifies that the selector considers eligible candidates beyond the legacy ten-option preview. |
| Currency and time | Pass | The contract returns exact EGP strings and UTC timestamps. The response uses the earliest selected candidate expiry and identifies supplier-confirmed availability. |
| Isolation and side effects | Pass | The endpoint requires an approved buyer and a buyer-owned address. The comparison leaves carts and orders out of the write path. |
| Snapshot and selection | Pass | PostgreSQL fixtures verify buyer isolation, frozen prices, concurrent retries, conflicting selections, cart and delivery-zone changes, expiry and cleanup. |
| Optional weighted fallback | Pass | Tests verify ranking with synthetic cost and delivery weights, then reload the stored versioned result through an API instance with no policy configured. |
| TOPSIS shadow comparison | Pass locally | The internal provider ranks the same eligible options. The buyer-visible result remains weighted when the provider agrees, differs, rejects data or is unavailable. |
| Mobile comparison freshness | Pass in local tests | The UI scopes options to the selected address and cart revision. It checks expiry at the deadline and again on foreground return. The checkout action stays above the optional comparison. Device verification remains open. |
| Checkout quote and confirmation | Pass locally | Checkout shows the current supplier and any difference from the saved preference. The mobile guard blocks the first confirmation of an expired or changed quote. Retrying an uncertain confirmation reuses the same quote and key. PostgreSQL verified replay after expiry without another order or outbox event. |
| Offline ranking evaluation | Pass on synthetic data | The same candidate totals and delivery days are replayed through weighted ranking and Python TOPSIS. A saved JSON dataset can be evaluated with the same command. |
| Remaining acceptance | Open | Confirm release weights and the default ranking method on representative pilot baskets. Verify strategy expiry and checkout on physical phones. |

Verified December 3, 2026 with the frozen pnpm lockfile, OpenAPI and client generation, `pnpm check` with 20 tests, `pnpm build`, and 24 PostgreSQL integration tests against a fresh migrated and seeded database. The API smoke test loaded Swagger, matched the served spec to the generated file and got HTTP 401 without a buyer session. No schema migration was needed for this read-only increment.

The next Phase 7 increment added migration `008_recommendation_snapshots.sql` with an expiry index and database constraints for the buyer address and first selection. On December 3, 2026, `pnpm check` passed 22 tests, `pnpm build` passed, and all 24 integration tests passed on a fresh PostgreSQL 17.12 database. A separate upgrade from `007` to `008` preserved the existing fixture buyer addresses and passed on a repeat run. Migration `008` was then applied to the configured local development database. The live Swagger page loaded, the served OpenAPI matched the generated file, and anonymous selection returned HTTP 401.

The TOPSIS increment passed four Python tests, 25 workspace checks and 24 native PostgreSQL integration tests on December 3, 2026. The integration fixture verified that NestJS sends the exact eligible totals and configured delivery days while storing the weighted result. A running FastAPI instance returned agreement and disagreement in loopback testing. A repeat after shutdown reported an unavailable provider. Audit records carry the algorithm and outcome with the candidate count. Shadow mode requires an explicitly configured weighted policy and loopback port. No migration is needed. [Run the local comparison](api.md#compare-topsis-locally)

### Compare ranking policies offline

Run `pnpm recommendations:evaluate` from the repository root with the locked ranking dependencies installed. It compares the current weighted selector and Python TOPSIS on eight synthetic baskets. The evaluator runs without an API instance or a database.

| Cost / delivery weight | Same supplier | Largest premium above cheapest (weighted / TOPSIS) | Largest delay above fastest (weighted / TOPSIS) |
| --- | --- | --- | --- |
| 40% / 60% | 6 of 8 | EGP 500 / 1,800 | 3 / 1 days |
| 50% / 50% | 3 of 8 | EGP 170 / 1,800 | 3 / 1 days |
| 70% / 30% | 4 of 8 | EGP 0 / 500 | 5 / 3 days |

At 40% and 50% cost weights, the slow-outlier basket produced the largest price difference. TOPSIS selected an option that cost EGP 1,800 more and arrived two days sooner than the weighted choice. The weights above are test inputs. Release weights and the default method require representative pilot results.

For a pilot replay, use `pnpm recommendations:evaluate <dataset.json>`. Include two to 100 eligible complete single-supplier options per basket. Use anonymous labels that preserve supplier order when both metrics tie. `totalMinor` is the delivered total in piastres, including tax and delivery. `deliveryDays` is the configured number of days. Cost weights are in basis points and delivery uses the remainder of 10,000.

```json
{
  "costWeightsBps": [5000, 7000],
  "baskets": [
    {
      "id": "basket-1",
      "candidates": [
        { "id": "supplier-01", "totalMinor": 99000, "deliveryDays": 3 },
        { "id": "supplier-02", "totalMinor": 105000, "deliveryDays": 1 }
      ]
    }
  ]
}
```

For each disagreement, the report subtracts the weighted supplier's total and delivery days from the TOPSIS supplier's values. A positive cost delta means TOPSIS costs more. A negative day delta means TOPSIS arrives sooner. Use the report alongside the [physical-device checkout checks](api/MOBILE_CONTRACT.md#verify-voice-search-and-basket-strategies) for Phase 7 acceptance.
