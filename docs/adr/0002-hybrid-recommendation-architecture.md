# Hybrid recommendation architecture

Status: Accepted direction, phased rollout. Source: the recommendation ADR supplied on December 3, 2026 and the Wholesale Marketplace backend roadmap.

NestJS owns candidate eligibility, organization and address access, catalog identity, money, delivery terms and order writes. The recommendation path has four layers.

| Layer | Owner | Release scope |
| --- | --- | --- |
| Candidate filtering | NestJS and PostgreSQL | Active approved suppliers, owned delivery address, coverage, compatible packs, current prices, MOQ and supplier minimum. The pilot uses supplier-confirmed availability. |
| Comparison | NestJS | Exact pack quantities, tax, landed cost, expiry and delivery days. |
| Ranking | Stateless Python with deterministic NestJS fallback | Weighted scoring and TOPSIS in v1 over the same versioned criteria and weights. Missing metrics cannot improve a score. |
| Optimization and intelligence | Stateless Python | OR-Tools allocation in the MVP. FP-Growth and XGBoost are later, independently flagged experiments. |

The retailer receives `lowest_total_cost`, `fastest`, `balanced` and `best_combination` and chooses at request time. `allowMultipleSuppliers=false` constrains the request to one supplier. `balanced` ranks single-supplier baskets. `best_combination` requires an eligible multi-supplier allocation. Phase 7 now saves eligible results and records the first available strategy explicitly selected for that recommendation. The initial retention is bounded by the earliest candidate expiry with a ten-minute ceiling. Selection is stored alongside the snapshot and expires with it. Long-term learning retention requires its own decision.

The Phase 7 endpoint uses the existing buyer cart as its exact-pack input. Current comparison and checkout callers keep their contracts. New strategy results serialize EGP currency amounts as decimal strings from integer piastres. The service reuses the existing tax and pricing calculation. The cart stays read-only during recommendations. Checkout owns revalidation and commercial writes. An optional versioned deployment policy enables the local weighted fallback for cost and delivery. Release weights and the Python TOPSIS default remain open.

The Phase 8 shadow adapter accepts only normalized data and a versioned objective. NestJS must recheck feasibility, recompute prices and delivery charges, and reject invalid solver or fallback output. An unavailable algorithm or infeasible request has an explicit reason. A fallback result should carry the algorithm version and `fallbackUsed=true`. Completion requires outage and infeasibility tests.

The ranking adapter sends delivered total in integer piastres and delivery days in existing deterministic order. The versioned TOPSIS contract applies vector normalization and the same policy weights as the NestJS baseline. Python returns the index of its preferred candidate. NestJS compares that index after persisting the weighted result. The comparison is bounded to 100 candidates, four concurrent calls per API instance and a 750 ms request deadline. The operating log records the algorithm version, candidate count and comparison outcome. The loopback service is opt-in.

## Decisions needed before activation

- Release weights and the ranking method default. Review disagreements and provider availability on representative baskets before changing the default. Complete cost and delivery metrics are required for the current comparison.
- The v1 objective minimizes delivered piastres, supplier count, last arrival in days and stable assignment IDs in order. Two suppliers maximum, whole lines only. Supplier-reported counted packs are held for ten minutes at quote time and released together on failed confirmation. See [stock holds and allocation](../api.md#stock-holds-and-allocation-shadow).
- Multi-supplier checkout grouping, cancellation, COD collection, shipment boundaries and pilot geography. The existing single-supplier COD ADR governs current orders.
- Long-term selection retention for learning and how the selected result becomes a checkout input.

[Phased roadmap and verification](../recommendation-phases.md) · [Mobile API contract](../api/MOBILE_CONTRACT.md)
