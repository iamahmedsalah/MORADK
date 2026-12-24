# MORADK backend sprints

This tracker maps the 16 phases in the Wholesale Marketplace backend roadmap to MORADK's delivery sprints. A checked item records work delivered and verified within the stated scope. A sprint can finish locally while later rollout work for the same roadmap phase remains open.

Update both checklists when sprint or phase scope changes. Add the test commands and results to the sprint's acceptance notes, record dependencies for open items, and set the next sprint after local acceptance passes.

The [hybrid recommendation phases](recommendation-phases.md) reconcile the supplied plan with the running backend and link the architecture decision and mobile contract.

The [mobile UI/UX plan before Live Test](design/mobile-ui-ux-before-live-test.md) adds delivery steps and acceptance examples for catalog search, Egyptian Arabic recordings, basket strategy comparisons and phone verification.

| Sprint | Roadmap phases | Status | Deliverable |
| --- | --- | --- | --- |
| 0. Foundation and first purchase | 0–4, 9–11 | Done locally | pnpm, Turborepo, NestJS, PostgreSQL SQL migrations, Swagger, Argon2id with legacy upgrade, organization approval, delivery addresses, one-supplier COD checkout, audited fulfillment and the transactional outbox. Google and biometric account flows have separate device and release gates. |
| 1. Offer comparison | 7 | Done locally | Compare up to ten offers for one canonical variant, exact quantity and owned address. Sort by payable total and verify parity with checkout. |
| 2. Catalog and listings | 5–6 | Done locally | Admin product creation with aliases and variants, catalog activation and archive, supplier variant discovery, and audited offer creation, pause and resume. |
| 3. Business setup and delivery | 3–4, 6, 10 | Done locally | Manage business profiles and active/default buyer addresses, configure audited supplier order minimums and delivery settings, and document local pilot coverage and manual verification. |
| 4. Catalog moderation and imports | 5–6, 10–11 | Done locally | Variant edits for existing products, barcode and supplier SKU rules, audited resolution of compatible unused duplicates, and validated catalog and offer imports. |
| 5. Pilot operations and release | 3–4, 9–11, 15 | In progress | Recovery and account deletion before public signup, real-device provider verification, staging checks, backups and restore drill, request tracing, and an operational runbook. |
| 6. Basket optimization | 7–9 | In progress | The buyer app presents all four strategy states and saves preferences. Counted stock holds and OR-Tools shadow comparison are implemented. Pilot evaluation and grouped checkout remain open. |
| 7. Arabic voice search | 5, 7, 12 | In progress | The buyer app shares one searchable catalog for Arabic and English discovery and voice review. Compare speech models on labeled Egyptian recordings and verify both phones. |
| 8. Frequently bought together | 13 | Data-dependent | Home and product pages use catalog rules for eligible offers. An offline association-pair report waits for adequate delivered baskets before comparing with popularity. |
| 9. Ranking experiments | 14 | Data-dependent | Report delivery-based time split counts, then compare XGBoost with the deterministic baseline and evaluate in shadow mode before rollout. |

## Sprint checklist

- [x] **Sprint 0 · Foundation and first purchase**
  - [x] Set up pnpm, Turborepo, NestJS, PostgreSQL migrations, seed data and Swagger.
  - [x] Deliver organization-scoped sessions and approval, Argon2id password hashing and legacy password upgrades.
  - [x] Verify one-supplier COD purchase, fulfillment transitions, audited decisions and the transactional outbox.
- [x] **Sprint 1 · Offer comparison**
  - [x] Rank offers for one variant, exact quantity and buyer address. Verify payable total parity with checkout.
- [x] **Sprint 2 · Catalog and listings**
  - [x] Create canonical products, variants and aliases. Archive or reactivate products.
  - [x] Discover variants and manage, pause or resume supplier-owned listings.
- [x] **Sprint 3 · Business setup and delivery**
  - [x] Manage business contact details and active/default buyer addresses.
  - [x] Set supplier minimums, fees, free shipping, lead times and coverage. Verify checkout repricing and historical order snapshots.
  - [x] Document local pilot coverage and manual approval.
- [x] **Sprint 4 · Catalog moderation and imports**
  - [x] Add or edit variants on existing products and validate GS1 barcodes.
  - [x] Enforce supplier-scoped SKU uniqueness and keep supplier SKUs out of buyer responses.
  - [x] Resolve compatible unused duplicate variants of the same product by audited admin decision.
  - [x] Import products and listings with row validation, independent writes and actionable error results.
  - [x] Verify the migration, generated API contract and PostgreSQL regression tests.
- [ ] **Sprint 5 · Pilot operations and release**
  - [x] Implement and verify backend password recovery, buyer account deletion, session revocation and retained order history with a test mail adapter.
  - [x] Connect bilingual recovery and deletion in the buyer app and export Android and iOS bundles.
  - [x] Verify the deletion and recovery web forms in the production portal build and in Chrome at narrow Arabic RTL and desktop English LTR widths.
  - [ ] Verify recovery and deletion UI on native devices.
  - [x] Document pilot approval, private document handling and release procedures.
  - [ ] Confirm live pilot zones, approved suppliers and private business-document handling.
  - [x] Verify Google claim validation and single-use challenge exchange in PostgreSQL integration tests.
  - [ ] Verify Google sign-in and biometric unlock on native devices and close applicable store requirements.
  - [x] Verify request tracing, a PostgreSQL restore rehearsal and the release smoke checks locally.
  - [x] Document development, Live Test and disposable test database targets. Identify the configured database host type in the redacted development banner.
  - [x] Verify admin access to the order and queue summary and paginated audit metadata on disposable PostgreSQL.
  - [ ] Provision an isolated Live Test database and connect the deployed API, worker and mobile test build.
  - [ ] Validate the deployed staging stack and rehearse off-host restoration.
  - [x] Select transactional email for account actions and keep order notifications in-app for the pilot.
  - [ ] Verify recovery and deletion delivery through the configured Resend sandbox.
- [ ] **Sprint 6 · Basket optimization**
  - [x] Add exact-pack basket comparison for eligible single suppliers. Verify checkout total parity and address isolation.
  - [x] Expose basket comparison in Swagger and wire it into the buyer cart.
  - [x] Expose the four strategy states in Swagger and implement exact-pack Cheapest and Fastest for one supplier.
  - [x] Persist eligible recommendation snapshots with bounded retention and record an idempotent buyer selection.
  - [x] Support opt-in versioned weighted ranking in NestJS for cost and delivery.
  - [x] Implement Python TOPSIS and compare it with the weighted fallback locally, including invalid responses and outages.
  - [x] Replay the same basket options through both selectors and report cost and delivery differences for each tested policy.
  - [x] Connect the buyer comparison screen to strategy snapshots and explicit selection feedback.
  - [x] Verify that the mobile comparison rejects snapshots with an old cart revision, a different address or a passed expiry. Keep the checkout quote action above the optional comparison.
  - [ ] Confirm release weights and review TOPSIS shadow results on representative pilot baskets.
  - [x] Share comparison cards between buyer and preview, group identical offers and show price and delivery differences.
  - [x] Add a floating dock over scrolling content for both roles, short bilingual labels, full-width cart address details and motion for cart rows and priority changes. Show one save action, ranking weights when available and the reason split delivery is unavailable. On 2026-12-15, `pnpm check` and all nine mobile basket tests passed, including tied offers and unavailable priorities.
  - [x] Add the scrollable offer sheet, responsive product cards, offer quantity controls, unsaved-cart guard, checkout breakdown and offline Product to checkout scenario.
  - [ ] Verify basket comparison, strategy expiry and selection feedback on physical Android and iPhone devices.
  - [x] Add safe dev configuration validation, structured operational logs, and per-action audit metadata.
  - [x] Show the four existing test accounts first on local demo sign-in and keep the regular form accessible.
  - [x] Display the configuration banner before local dev startup and verify that valid, missing, and invalid settings expose only names and statuses.
  - [x] Verify the Windows LAN development workflow through Metro, API and portal, and add redacted mobile request tracing.
  - [x] Verify that local Graphify watch refreshes the code index on a saved change. Keep the manual refresh command in the repository workflow.
  - [x] Automatically rebuild the API, regenerate Swagger and the typed client, and run development checks after source saves.
  - [x] Apply Soft Glass and the MORADK assets to the buyer app with persisted Arabic and English settings.
  - [x] Connect the language preference to navigation direction and animate language changes and sign-in results. Add opt-in local buyer demos.
  - [x] Add the swipeable first-run introduction, dedicated login and signup screens, and email verification before buyer creation.
  - [x] Add Lucide icons and the branded SVG loading state. Verify the lockfile, workspace checks, and Android and iOS exports.
  - [x] Rebuild mobile sign-in and registration, add buyer and supplier screens against the existing API, and map the 53 Soft Glass files to live screens and development previews.
  - [ ] Accept the Soft Glass screens on physical Android and iPhone, including sign-in, centered loading and checkout.
  - [ ] Verify tab icons, directional controls and the SVG loading state on installed Android and iOS builds with large text, screen readers and Reduce Motion.
  - [ ] Compare Arabic and English text alignment and gestures on real Android and iPhone devices. Verify Google sign-in and signup on both internal builds.
  - [ ] Verify launcher icons, native direction changes and screen-reader order on installed Android and iOS builds.
  - [x] Review the current multi-supplier request and result handling and document the [basket allocation plan](design/basket-allocation-plan.md) on 2026-12-15. The previous opt-in suppressed cheapest and fastest results.
  - [x] Preserve eligible single-supplier results for both flag values and add six offline split-basket cases with separate delivery charges and a shipment sheet.
  - [x] Retain scoped per-line candidates and evaluate proposed assignments internally with exact packs, expiry, a two-supplier limit, per-shipment minimums, tax and delivery. On 2026-12-15, API regeneration, 33 infrastructure tests, 17 API tests, 30 fresh PostgreSQL integration tests, Android and iOS export and Graphify refresh passed.
  - [ ] Verify the split preview on physical devices with large text, both locales and reduced motion. Validate grouped fulfillment before opening real allocation.
  - [x] Approve the v1 whole-line limit of two suppliers, single-supplier ties, ten-minute holds and all-or-nothing confirmation.
  - [ ] Implement linked orders and post-acceptance COD collection and cancellation rules.
  - [x] Implement bounded Python OR-Tools shadow allocation with an independently priced NestJS reference. On 2026-12-15, 60 generated cases matched exhaustive search. Local HTTP smoke matched 50,000 piastres for two shipments.
- [ ] **Sprint 7 · Arabic voice search**
  - [x] Cover Egyptian carton spellings and duals in typed discovery and transcript matching.
  - [ ] Measure held-out bilingual Recall@5 and p95 with five concurrent requests and evaluate real recordings.
  - [x] Add a development-only recording, transcript and product confirmation preview using synthetic input.
  - [x] Add buyer-only transcript matching and numeric quantity suggestions, and verify the generated Swagger contract and PostgreSQL integration tests.
  - [x] Verify buyer access, WAV validation, cloud provider contracts and the transcript-to-catalog flow with test adapters.
  - [x] Verify common Egyptian Arabic quantity words followed by a known pack unit in transcript fixtures.
  - [x] Connect mobile recording, editable transcript review, product selection and explicit offer quantity confirmation.
  - [x] Add Arabic and English search, approximate voice candidates and a consent-gated cloud evaluation tool.
  - [x] Add explicit Deepgram and Groq buttons, Egyptian and multilingual Deepgram modes, and a development comparison screen for the same recording.
  - [x] Connect buyer discovery to a shared search bar and compact screen header. Preserve the search and filters when switching delivery address.
  - [x] Prefer Deepgram in the mobile provider picker when configured. Keep Groq selectable and let the buyer use either lab transcript for explicit catalog review.
  - [x] Record the buyer's confirmation that the voice search flow worked on their phone.
  - [ ] Evaluate Egyptian Arabic transcription on representative recordings, including brand names, pack sizes, quantities and background noise.
  - [ ] Verify microphone permissions, text fallback, ambiguous matches and quantity correction before cart writes on physical Android and iPhone devices.
- [ ] **Sprint 8 · Frequently bought together**
  - [x] Measure delivered orders, distinct-product baskets and represented buyers with an aggregate read-only report.
  - [x] Show catalog and reorder recommendations for the buyer’s owned delivery address. Add an offline pair-rules comparison against popularity.
  - [ ] Build versioned association rules after sufficient eligible completed orders exist. Check recommendation availability.
- [ ] **Sprint 9 · Ranking experiments**
  - [x] Verify delivery-event cutoff and temporal coverage reporting on PostgreSQL fixtures.
  - [x] Implement and verify an offline top-ten popularity baseline using only pre-cutoff baskets and post-cutoff evaluation.
  - [ ] Measure the baseline on eligible pilot orders. Evaluate XGBoost before shadow testing or enabling a feature flag.

## Roadmap phase checklist

- [ ] **Phase 0 · Requirements, domain model and decisions**
  - [x] Document the one-supplier COD, EGP pricing, approval and supplier-confirmed availability rules for the first purchase.
  - [ ] Confirm live pilot geography and business acceptance criteria. Confirm split-order and reservation rules if basket optimization proceeds.
- [x] **Phase 1 · Monorepo, backend foundation and local infrastructure**
  - [x] Set up the workspace, API, database and worker, JSON validation, health checks and local run commands.
- [x] **Phase 2 · Database design and seed data**
  - [x] Use versioned PostgreSQL SQL migrations and typed queries for MORADK's data layer. Verify reproducible fixtures and migration checksums.
- [ ] **Phase 3 · Authentication, authorization and onboarding**
  - [x] Enforce membership, approval, role and organization boundaries. Deliver session rotation, Argon2id migration and local Google account flows.
  - [x] Implement recovery and buyer deletion and verify credentials, sessions and historical records in PostgreSQL tests.
  - [ ] Verify live sandbox email, confirm retention and lost-mailbox support, and finish mobile Google/biometric device and release checks.
- [ ] **Phase 4 · Retailer and distributor profiles**
  - [x] Support business profiles, active/default delivery addresses, supplier zone settings and audited approval.
  - [ ] Verify private document handling and confirm warehouse or dispatch management needs for the pilot.
- [ ] **Phase 5 · Canonical catalog and product matching**
  - [x] Create products, variants and Arabic/English aliases. Search and discover variants for supplier listings.
  - [x] Deliver variant moderation, barcode matching, same-product duplicate decisions and catalog imports.
  - [x] Add a separate bilingual fixture catalog, transactional import preview, and indexed alias, barcode and typo-aware search.
  - [ ] Decide how to reconcile duplicates across products and variants with listings. Evaluate manufacturer codes and ambiguous alias or fuzzy matching.
- [ ] **Phase 6 · Distributor offers, pricing, inventory and delivery**
  - [x] Deliver supplier offer controls, tiers, MOQ, supplier minimum, availability freshness, delivery fees and coverage.
  - [x] Deliver supplier SKU rules and bulk listing imports.
  - [ ] Confirm requirements before implementing stock quantities, movements, reservations or scheduled price lists.
- [ ] **Phase 7 · Search, comparison and scoring**
  - [ ] Check offer sheet dismissal, focus return, large text and reduced motion on Android and iOS.
  - [ ] Check the dock over scrolling content on both platforms in light and dark modes, Arabic and English. Verify long addresses, safe-area clearance, large tab labels and an unobstructed last cart action.
  - [ ] Verify the mobile comparison layout against repeatable cheapest, fastest, balanced and unavailable fixtures.
  - [x] Compare eligible offers with deterministic ranking by payable total, delivery time and offer ID.
  - [x] Compare complete single-supplier baskets using the cart's exact pack configuration.
  - [x] Select Cheapest and Fastest from all eligible single-supplier baskets and return an explicit state for each of the four strategies.
  - [x] Persist eligible recommendation runs, verify buyer scope and record the first strategy selected.
  - [x] Verify opt-in weighted fallback and retained ranking policy version.
  - [x] Compare the weighted result with Python TOPSIS in shadow mode using synthetic fixtures.
  - [x] Verify the offline evaluator with eight synthetic baskets, three weight profiles and a supplied JSON sample.
  - [x] Present available strategies and their expiry in the buyer app and record the buyer's selected preference.
  - [x] Load current basket strategies automatically by address and cart revision. Keep selection and checkout explicit.
  - [x] Recheck snapshot expiry when the app comes to the foreground and hide withdrawn comparisons. Reload the cart when the API reports a changed revision.
  - [x] Show the saved comparison beside the checkout quote and check whether its supplier, cost and delivery still agree. Keep checkout confirmation tied to the current quote.
  - [x] Hide expired or changed quotes before the first confirmation and preserve the same request when the outcome is uncertain.
  - [ ] Compare the methods on representative baskets under an approved ranking policy and confirm the default.
- [ ] **Phase 8 · Python recommendation service and OR-Tools**
  - [x] Record Python and OR-Tools split optimization as MVP scope in the hybrid ADR.
  - [x] Implement the bounded private Python ranking interface and add reproducible local startup and tests.
  - [x] Implement whole-lines-v1, aggregate minimums and shipping, outage fallback, invalid-result rejection and stock validation.
  - [ ] Measure disagreement, latency and eligibility on representative pilot baskets before activation.
- [ ] **Phase 9 · Cart, checkout, orders and inventory consistency**
  - [x] Verify single-supplier carts, revalidated checkout quotes, idempotent COD order placement, order history and audited transitions.
  - [x] Add stock reporting, hold expiry, transactional confirmation and cancellation restoration. Migration 011 and 30 integration tests passed on fresh PostgreSQL. 33 infrastructure tests, 18 API tests and 5 Python tests passed. OpenAPI and TypeScript regenerated.
  - [ ] Verify collection and operating procedures in the pilot.
- [ ] **Phase 10 · Admin, operations and audit**
  - [x] Approve businesses, moderate product visibility and inspect or retry failed jobs through admin APIs.
  - [x] Verify the audited catalog duplicate decision trail.
  - [x] Verify the admin order and queue summary and paginated audit metadata for pilot diagnostics.
  - [ ] Confirm Live Test operator access, pilot alert thresholds and production monitoring.
- [ ] **Phase 11 · Background jobs, notifications and integrations**
  - [x] Process durable in-app notifications using the transactional outbox with retry and deduplication.
  - [x] Queue recovery and deletion email for the worker with deduplicated, bounded retries.
  - [ ] Verify the Resend sender in a sandbox. Evaluate remaining outbound provider or import job requirements.
- [ ] **Phase 12 · Voice search and assisted parsing**
  - [x] Verify exact catalog-name and alias matching for transcript text, including ambiguous matches, missing quantities, and active product visibility.
  - [x] Verify authenticated WAV handling and cloud provider integration using test services.
  - [x] Connect the mobile flow to the existing WAV and transcript APIs and require explicit product and pack confirmation.
  - [x] Support approximate candidates and an offline speech evaluation report with speaker separation and per-clip consent for cloud comparison.
  - [x] Expose configured cloud transcription providers to approved buyers and send each clip only to the service explicitly selected.
  - [x] Record the user's successful phone trial of the buyer voice flow.
  - [ ] Verify Egyptian Arabic transcription accuracy and buyer confirmation on physical Android and iPhone devices.
- [ ] **Phase 13 · FP-Growth recommendations**
  - [x] Count delivered multi-product baskets and represented buyers using a read-only readiness command.
  - [x] Compare support-filtered product pairs with popularity offline when both time splits meet the evaluation minimum.
  - [ ] Gather eligible completed order data, version item associations and validate display eligibility.
- [ ] **Phase 14 · XGBoost ranking**
  - [x] Verify readiness counts before and from an explicit UTC split on the delivery-event timestamp.
  - [x] Verify the deterministic popularity baseline with separate training and evaluation baskets.
  - [ ] Validate the dataset and baseline, measure offline performance, and exercise shadow mode and a feature flag before rollout.
- [ ] **Phase 15 · Testing, security, performance and production readiness**
  - [x] Run local lint, format, type, unit, Swagger and PostgreSQL checks.
  - [x] Verify a successful response against the runtime schema for every published API operation. Exercise anonymous rejection and role and buyer-approval checks.
  - [x] Compare the full served OpenAPI document with the generated contract in the pilot smoke script.
  - [x] Add a bounded pilot load command for health, sign-in capabilities and authenticated catalog reads with aggregate latency and failure reporting.
  - [x] Verify local production-portal smoke, trace correlation and a PostgreSQL backup restoration drill on synthetic data.
  - [x] Add environment validation and restrict operational and audit event fields.
  - [ ] Exercise the deployed staging stack, load checks, device verification, monitoring and off-host restoration before launch.

## Sprint 2 acceptance

- An approved platform admin can register a product with variants and aliases or archive and reactivate it. Exact duplicate products within the same brand and category return a conflict. Invalid variants roll back the whole creation.
- An approved supplier can discover active variants and create an offer with valid pack sizes, tiers and availability. Repeated creation of the same supplier, variant and pack combination returns a conflict.
- Suppliers can pause and resume their own offers. Status changes are audited, and paused listings leave buyer search and comparison. Offer availability remains subject to supplier confirmation.
- Verified December 1, 2026 with `pnpm check` and `pnpm run test:integration` against PostgreSQL 17. The catalog test covers rollback, duplicate requests, supplier isolation, and visibility in buyer comparison. Swagger and the TypeScript client include all five new operations.

## Sprint 3 acceptance

- Approved buyers and suppliers can edit their own business name and contact details. The approval decision stays in the admin review workflow.
- Buyers can edit, archive and select a default for their active delivery addresses. Existing accounts receive a default through the migration. Archived addresses leave catalog and checkout selection, and existing orders retain their delivery snapshot.
- Suppliers configure their own minimum subtotal, coverage, zone charges, free-shipping thresholds and delivery days. Comparison and checkout read those settings and revalidate outstanding quotes at order placement. The API audits business and delivery changes.
- The [operations runbook](operations.md#pilot-coverage-and-manual-business-verification) defines Dokki and Giza for local acceptance and documents the manual approval steps. Confirm production pilot zones with suppliers during Sprint 5.
- Verified December 1, 2026 with `pnpm check` and all 14 PostgreSQL integration tests on PostgreSQL 17.12. Also verified the migration from `003` with existing addresses, quotes and coverage. Swagger and the generated TypeScript client expose the new operations.

## Sprint 4 acceptance

- Admins can add or edit catalog variants, validate equivalent barcode formats and review a conflicting variant ID. The API preserves pack identity once a variant has listings or receives a merge.
- Admins can merge an unused duplicate into a compatible variant of the same product with a recorded reason. Supplier lookup excludes the merged source. Broader merges remain open under Phase 5.
- Suppliers can assign and clear unique inventory codes within their organization. Buyer responses omit supplier SKUs. Admin catalog and supplier offer imports validate and commit rows independently, with up to 20 rows per request.
- Verified December 1, 2026 with `pnpm check`, `pnpm run generate:api`, and all 16 integration tests on PostgreSQL 17.12. The `004` to `005` upgrade preserved existing offer IDs and versions, order snapshots and lookup for existing barcodes.

## Sprint 5 acceptance

- December 3, 2026. A read-only query reached the development PostgreSQL configured in the root `.env` and verified that migrations are recorded. The configuration banner classifies loopback and network URLs without printing connection details. Live Test provisioning and deployment remain open. [Database environment guide](operations.md#development-and-live-test-databases)
Use the [Sprint 5 verification runbook](operations.md#sprint-5-verification) for test steps and the evidence needed for each open item.

- Verified December 1, 2026 with `pnpm check`, `pnpm run generate:api` and all 19 integration tests on PostgreSQL 17.12. Tests exercise generic account responses, email retry with the same action, concurrent code consumption, expiry, cross-account confirmation rejection, revocation, deletion and preservation of order snapshots. The `005` to `006` migration preserved accounts, links and order fingerprints on a populated database.
- The Next.js production build served both account forms. Chrome rendered them in Arabic RTL at 390 px and English LTR at 1280 px. The local smoke test passed through the portal with the API in staging mode and matched the health request ID to the API log. Compose configuration validated. Android and iOS Expo bundle exports passed.
- A custom-format PostgreSQL dump restored into a new local database with outbound services disabled. The summaries matched across six migrations, two orders, two order lines, 44 audit events, two deleted accounts and the outbox counts. The synthetic drill does not measure the off-host recovery objective.
- Live pilot zones and private document handling require participating suppliers and a confirmed operator process. The staging origin, Resend sandbox, signed devices and store-release prerequisites remain open. Keep self-service registration disabled while these checks remain open. [Pilot runbook](operations.md#pilot-release-smoke-test)

## Sprint 6 acceptance

- December 8, 2026. The cart subscribes to pending confirmation without a fetch and retains the same quote and key for retry. Pull-to-refresh reloads the cart and saved addresses. New Balanced snapshots carry the applied price and delivery weights, which the phone formats as percentages. OpenAPI and the TypeScript client regenerated. `pnpm check` passed 41 tests and all 30 integration tests passed on fresh PostgreSQL, including weights on new snapshots and compatibility with stored snapshots that omit them. Metro served the updated Android and iOS bundles over the LAN. Physical-device acceptance and release weights remain open. [Phone checks](api/MOBILE_CONTRACT.md#verify-pull-to-refresh-and-balanced-on-a-phone)
- December 8, 2026. `pnpm recommendations:evaluate` compared weighted ranking with Python TOPSIS on eight synthetic baskets at three cost and delivery weight profiles. It also accepted a separate JSON sample. The report records supplier agreement and differences in delivered price and days. `pnpm check` passed 41 tests, the four Python ranking tests passed and 30 integration tests passed on fresh PostgreSQL 17.12. Graphify resolved the evaluator and both selectors. [Results and dataset format](recommendation-phases.md#compare-ranking-policies-offline)
- December 8, 2026. The checkout review distinguishes the current supplier and price from the saved comparison. Expired or changed quotes require an explicit refresh before a first submission. Retries after an uncertain response keep the same quote and key within the signed-in session. `pnpm check` passed 39 tests, the four Python ranking tests passed and 30 PostgreSQL integration tests passed on a fresh database, including a successful replay after the original quote's expiry with one order and one outbox event. Expo development bundles exported for Android and iOS, and Graphify refreshed. Phase 7 pilot weights and phone checkout acceptance remain open. [Checkout and comparison acceptance](recommendation-phases.md#phase-7-local-acceptance)
- December 8, 2026. Cart recommendations check the address, revision and deadline before display and before selection. The UI hides expired comparisons on foreground return and offers a refresh. The checkout quote action appears above the comparison. The workspace checks cover stale and expired data, and 30 tests passed against fresh PostgreSQL 17.12, including checkout pricing and recommendation selection. Android and iOS development bundles exported. Pilot weights and the physical-phone run remain open. [Phase 7 acceptance](recommendation-phases.md#phase-7-local-acceptance)
- December 8, 2026. The buyer comparison tab displays the four strategy outcomes from `POST /recommendations/strategies`. It checks address, cart revision and expiry, records the chosen preference, and reloads a snapshot if another selection was recorded first. Checkout uses its existing cart and quote. Android and iOS bundle exports passed. Physical-device acceptance and pilot weights remain open. [Mobile verification steps](api/MOBILE_CONTRACT.md#verify-voice-search-and-basket-strategies)
- December 3, 2026. Python TOPSIS compares the eligible basket with the weighted result after snapshot creation. `pnpm check` passed 25 tests, `pnpm run test:ranking` passed four tests, and all 24 tests passed against a fresh native PostgreSQL database. A live loopback run recorded agreement, disagreement and provider outage. Swagger and the typed client regenerated, and Swagger access was verified in local and non-local modes. The ranking watcher tests Python source and lockfile edits. [Local TOPSIS setup](api.md#compare-topsis-locally)
- Next Sprint 6 work is to evaluate representative pilot baskets, confirm release weights and the default ranking method, and verify checkout on physical phones. Run allocation in shadow mode on counted offers before changing the buyer contract. [Open ranking and allocation decisions](adr/0002-hybrid-recommendation-architecture.md#decisions-needed-before-activation)
- December 3, 2026. Migration `008` adds expiring recommendation snapshots. Buyer-scoped reads and selection feedback preserve the first confirmed choice under concurrent retries. Explicitly configured weights enable a versioned NestJS fallback for delivered cost and delivery days. All 24 integration tests passed on PostgreSQL. The upgrade from `007` preserved the fixture buyer addresses and was applied locally after verification. [Snapshot and ranking acceptance](recommendation-phases.md#phase-7-local-acceptance)
- December 3, 2026. `POST /recommendations/strategies` exposes all four strategy states and selects the cheapest and fastest complete single-supplier options from the current cart. The live contract preserves exact pack pricing, buyer address scope and supplier confirmation, and serializes new money fields as decimal EGP strings. The PostgreSQL fixture preferred different suppliers for the two objectives. Swagger and the generated client include the route. [Phase 7 acceptance](recommendation-phases.md#phase-7-local-acceptance)
- An approved buyer can compare the current cart at one of their active addresses. An option requires one supplier that covers the address and has fresh offers for every line with the same variant, pack size, sale unit and quantity.
- The API uses checkout's pricing functions for quantity breaks, taxes, supplier minimums and delivery. It applies shipping to the basket once. Options are ordered by payable total, lead time and supplier ID.
- The buyer cart shows up to ten options with delivery and expiry. Results belong to the requested address and cart revision. Prices expire when the first displayed option reaches its deadline. [API example](api.md#compare-a-complete-basket)
- Verified on December 1, 2026 with `pnpm check`, 20 PostgreSQL 17.12 integration tests and Android and iOS Expo bundle exports. Google tests cover invalid claims and concurrent exchanges using a mocked provider verifier. Basket tests cover incomplete suppliers, unavailable offers, address isolation, price parity and cart revision.
- To exercise the buyer UI, sign in with the Dokki demo buyer, add two Nile oil cartons and one Nile rice pack, then open the cart and select the Dokki address. Tap **Compare basket totals** and **حساب إجمالي الطلب** to compare the Nile result with checkout. Remove an item or choose another address to verify the previous comparison is cleared. [Physical phone preview](../README.md#physical-phone-on-wi-fi)
- Development hardening passed `pnpm check`, including three configuration checks and seven API tests, plus 20 integration tests on PostgreSQL 17.12. The Windows `pnpm dev` smoke test started all three services, reached the API through the portal proxy, matched the request ID to the API log, and checked that the connection string stayed out of captured output. [Development validation and audit](operations.md#development-validation-and-audit)
- The buyer app uses the supplied brand assets, Soft Glass surfaces and one Arabic/English message catalog. Expo exported Android and iOS Hermes bundles against the frozen lockfile. Physical device evidence for launcher icons, native direction, accessibility and identity flows remains open. [Mobile design guide](design/moradk-mobile.md)
- Live language switching and demo sign-in passed `pnpm check` and Android and iOS bundle exports. Both release bundles excluded the demo credentials. The 20 PostgreSQL integration tests exercised the seeded buyers and approval checks. The Android emulator could not start in the sandbox, so visual verification is pending.
- Buyer email signup passed `pnpm check`, Swagger and client generation, and all 21 PostgreSQL 17.12 integration tests. The tests cover an expired code, a code bound to another address, duplicate business identifiers, concurrent confirmation, Argon2id password storage, and pending buyer access. Android and iOS Expo bundles exported successfully. Expo configuration generated the iOS Google callback with a test client ID. Visual checks on both phones, real Google sign-in and signup, and delivery through Resend remain open. [Buyer entry verification](operations.md#buyer-entry-and-registration)
- The mobile icons and loading animation passed `pnpm install --frozen-lockfile`, `pnpm check` and `pnpm --filter @moradk/mobile run export --platform all`. The installed `react-native-svg` version matches Expo's bundled native module manifest. Physical-device rendering, screen-reader announcements and Reduce Motion behavior remain open. [Mobile design verification](design/moradk-mobile.md#verification)
- The Soft Glass increment adds compact sign-in and signup, a 112 dp startup mark, protected buyer and supplier navigation, address management, product comparison, COD checkout and supplier operations. The coverage matrix was checked against all 53 files in `canvas.json`. The Graphify index includes the new buyer, supplier and preview modules. [Screen coverage and device test steps](design/mobile-screen-coverage.md)
- All six local configuration tests passed, including the development preview flag. Leave the final workspace check, native exports, fixture exclusion and physical-device flows open until verified. The Android emulator booted, but Expo Go installation stalled before the app could be exercised. Sprint 7 has an interactive voice preview ready for UI review. The transcription backend is pending.
- December 3, 2026. The loopback-only API reproduced the phone connection failure. `pnpm dev:lan` started the API, worker and portal. The LAN probe reached API health and auth capabilities, the portal proxy returned a request ID, Metro served the Android development bundle using the Wi-Fi host, and the Dokki buyer sign-in returned HTTP 200 over the LAN address from Windows. `pnpm check` passed with 10 configuration tests and 7 API tests. The phone-side Wi-Fi and firewall check remains open. [Development validation and audit](operations.md#development-validation-and-audit)
- December 3, 2026. On Windows, `pnpm dev:phone` started the API, worker and portal using native PostgreSQL and printed the Expo Go QR after checking LAN readiness. API health, the portal proxy and the Expo manifest returned HTTP 200 on Windows. `Ctrl+C` closed all three development listeners and left PostgreSQL running. `pnpm check` passed with 11 configuration tests and 7 API tests. The added configuration test verifies that the startup command refuses a remote database without printing its connection string. [Phone development command](../README.md#physical-phone-on-wi-fi)
- December 3, 2026. Verified the Swagger link in `api.started` using the listening port for loopback and LAN bindings. Preview, staging and production omitted `swaggerUrl` and returned HTTP 404 for Swagger UI. [Swagger startup link](api.md#try-a-request-in-swagger)
- December 3, 2026. `pnpm graphify:watch` detected saved code changes and rebuilt the ignored local index on Windows. `pnpm graphify:update` verified the final refresh and the updated graph resolves the transcript parser and ranking baseline. [Local code navigation](../README.md#local-code-navigation)
- December 3, 2026. The development watcher applied a saved API contract edit to the running API, generated OpenAPI file and TypeScript client. A regression verifies that generated writes are ignored, overlapping edits are queued and builds can recover from a failed edit. The watcher runs API tests against the build used for generation. [Windows development setup](../README.md#run-with-an-existing-postgresql-instance)
- December 3, 2026. The native local stack passed the portal release smoke script, including the voice operations in OpenAPI and anonymous admin rejection. The loopback API also returned HTTP 200 and a request ID for all 30 health and authentication-capability requests with five concurrent clients. These measurements apply to the Windows development stack. [Pilot release smoke test](operations.md#pilot-release-smoke-test)

## Sprint 7 acceptance

- December 13, 2026. Shopping UI increment. pnpm check passed with 31 infrastructure and 15 API tests, including pack boundaries and tax-inclusive fixture totals. Graphify resolved OfferSheet, PackField and ShoppingPreview after refresh. Offline Expo exports used a placeholder HTTPS origin. The Android development bundle contained the preview marker and Product to checkout label. Neither was present in the iOS or Android release bundles. Device acceptance remains open.
- December 13, 2026. The new typed and transcript cases cover كارتونة, كرتونتين, كرتونيتن, ٢ كارتونة and اتنين كارتونة, a two-product request and a pack-only negative. All 30 disposable PostgreSQL tests passed including the API coverage gate. pnpm check passed with 29 infrastructure and 15 API tests. The bilingual mobile fixtures verify three delivered totals and equivalent-offer grouping. Expo exported Android and iOS bundles offline with a placeholder HTTPS API origin. Recorded audio and native UI acceptance remain open.
- December 13, 2026. A direct parser check reproduced missing quantities and pack types for `كارتونة`, `كرتونتين` and `كرتونيتن` before a product name. The numeric and separate spoken-number controls both returned two cartons. The planned fixes and comparison fixtures are tracked in the [mobile UI/UX plan](design/mobile-ui-ux-before-live-test.md).
- December 8, 2026. The user reported a successful phone trial of the voice search flow and approved moving on to basket comparison. Device model, OS, recording sample count and per-provider scores were unspecified. Keep the broader recording benchmark and Android/iPhone release checks open.
- December 8, 2026. Expo selects Deepgram when configured, with Egyptian Arabic as the initial mode. Groq stays selectable. The development lab can send either editable transcript into product review and the mobile timer uses the capture deadline. `pnpm check` passed 36 tests and all 30 integration tests passed against fresh PostgreSQL 17.12, including WAV handling and mocked cloud providers. Android and iOS development bundles exported and `pnpm graphify:update` refreshed the index. Real Egyptian audio accuracy, microphone permissions and product and pack confirmation on physical phones remain open. [Phone acceptance steps](api/MOBILE_CONTRACT.md#verify-voice-search-and-basket-strategies)
- December 8, 2026. Home and Departments share the catalog search field with an embedded microphone. Voice search and product detail use the compact header with their own Back action. `pnpm check` passed 33 tests, Expo development bundles exported for Android and iOS, and `pnpm graphify:update` refreshed the component index. The local API was stopped during the standalone smoke attempt. Physical-phone acceptance of the layout and voice flow remains open. [Buyer design plan](design/moradk-mobile.md#buyer-design-system-plan)
- December 8, 2026. Deepgram Nova-3 and hosted Groq Whisper Large V3 replace the previous speech providers. `pnpm check` passed 33 tests, OpenAPI and the TypeScript client regenerated, and development bundles exported for Android and iOS. Fresh PostgreSQL passed all 30 integration tests covering 78 published operations. The mocked speech tests verified that both services receive identical WAV bytes, Deepgram uses `ar-EG` or Arabic and English language hints, unauthorized buyers are blocked, and a rate limit prevents further provider calls. `pnpm graphify:update` refreshed the code index. Real provider accuracy and physical-phone acceptance remain open. [Cloud setup](api.md#enable-deepgram-and-groq-in-expo)
- December 8, 2026. `pnpm check` passed all 32 tests. OpenAPI and the TypeScript client regenerated. `pnpm test:integration` passed all 30 tests on fresh disposable PostgreSQL 17.12 and verified successful responses for all 75 published operations. Coverage includes text and barcode search, Egyptian spoken quantities, address scope, eligible recommendations and import preview rollback. `pnpm graphify:update` refreshed the code graph and a follow-up query resolved the catalog discovery modules.
- The isolated catalog fixture produced 1,200 products, 2,500 variants and 5,000 offers with the same counts after a repeat run. A local smoke test measured a p95 of 211 ms across 75 Arabic, English and typo search requests with five concurrent clients. The automatic report processed a synthetic WAV through a mock speech provider and the live catalog API. [Catalog fixture and phone setup](operations.md#try-catalog-discovery-with-synthetic-data) · [Egyptian Arabic evaluation](api.md#evaluate-egyptian-arabic-voice-search)
- The Android and iOS Hermes bundles exported with Home, Departments, shared search, catalog recommendations and automatic basket strategies. Device acceptance covers address and filter changes, microphone handling and buyer confirmation before cart writes. [Physical phone acceptance](api/MOBILE_CONTRACT.md#verify-voice-search-and-basket-strategies)
- December 8, 2026. Android and iOS bundles exported the mobile recorder with the visible countdown, cancel control and transcript review. The local WAV tests passed. The next acceptance run uses Expo on physical phones with an approved buyer fixture. [Mobile verification steps](api/MOBILE_CONTRACT.md#verify-voice-search-and-basket-strategies)
- December 8, 2026. The buyer catalog connects native microphone capture, editable text, explicit candidate selection and offer quantity confirmation. WAV capture is capped at 15 seconds and held in memory. Buyers can still type and search when permissions or transcription fail. The parser handles Egyptian spoken quantities joined by `و` before a known pack unit. The PostgreSQL fixture also verifies that a conjunction in a catalog name remains intact.
- The Android and iOS Hermes bundles exported successfully and Expo config inspection confirmed both microphone permissions with background capture disabled. The two WAV regression tests check the binary header and size limit. A mocked network smoke verified that the authenticated WAV bytes survive session refresh and replay. Physical microphone and transcription accuracy tests remain open.
- The voice-search endpoint lets approved buyers review ordered product suggestions with a parsed quantity and unit for each line. Ambiguous or unavailable matches remain explicit. This step has no cart or order writes. [Swagger example](api.md#review-a-voice-search-transcript)
- Verified December 3, 2026 with `pnpm check` (11 configuration tests and 7 API tests, including both Swagger tests), `pnpm run generate:api`, and 22 integration tests against a fresh local PostgreSQL database. The new regression covers Arabic names and diacritics, English aliases, both Arabic digit sets, invalid quantities, ambiguous and archived products, buyer approval and supplier access, and unchanged carts and orders.
- A Windows API smoke test returned HTTP 200 for Swagger, the generated OpenAPI document and the demo buyer transcript. The example suggested two cartons of sunflower oil and three bags of Egyptian rice. An anonymous request returned HTTP 401.
- December 3, 2026. `pnpm run generate:api`, `pnpm check`, and 24 integration tests passed on native PostgreSQL. A loopback test service verified authenticated WAV forwarding, Arabic transcription settings, unsupported and oversized audio, no speech, provider failure and reuse of the transcript in catalog search. Egyptian Arabic accuracy on real recordings and the phone confirmation flow remain open. [Current transcription setup and sample request](api.md#enable-deepgram-and-groq-in-expo)
- December 3, 2026. PostgreSQL tests matched transcripts containing `إتنين كرتونة` and `تلات أكياس` with terminal punctuation. The parser recognizes these quantity words only with a known pack description. [Transcript examples](api.md#review-a-voice-search-transcript)
- Keep Sprint 7 active until Android and iPhone pass the native recording and confirmation flows and the labeled Egyptian Arabic benchmark selects a speech model. Sprint 8 can progress in parallel when the pilot provides enough delivered baskets. [Mobile verification steps](api/MOBILE_CONTRACT.md#verify-voice-search-and-basket-strategies)

## Sprint 8 and 9 data readiness

- December 8, 2026. `pnpm recommendations:associations` exercised the delivered-basket gate on the isolated catalog fixture and reported zero eligible delivered baskets. The PostgreSQL suite and offline unit tests verify the time split and comparison with popularity. Keep learned association rules and XGBoost gated on eligible pilot data. [Offline comparison and thresholds](operations.md#try-catalog-discovery-with-synthetic-data)
- December 3, 2026. The PostgreSQL regression verified the delivery-time cutoff and counts distinct canonical products when one order includes multiple variants of the same product. `pnpm run recommendations:readiness 2026-12-01` found zero delivered orders and zero multi-product baskets in the local development database on both sides of the cutoff. Association-rule training, ranking experiments and rollout gates remain open until eligible data is available. [Readiness report](operations.md#check-data-for-recommendations-and-ranking)
- December 3, 2026. The offline popularity baseline scored one held-out basket with one matching item out of two. The fixture verified that the product appearing only after the cutoff stayed outside the trained ranking. The local run returned `popularityBaseline: null` because neither period had delivered orders. `pnpm check` and 24 PostgreSQL integration tests passed. [Baseline report](operations.md#check-data-for-recommendations-and-ranking)

## Phase 15 API acceptance

- December 13, 2026. The current checkout publishes 78 API operations. `pnpm check` passed, including mobile basket and checkout regressions and two tests of `pnpm pilot:load` covering request concurrency, token scope, redirect handling and invalid replies. Graphify was refreshed. [Pilot load procedure](operations.md#run-the-pilot-load-check)
- December 13, 2026. All 30 PostgreSQL integration tests and all four Python ranking tests passed. The API-only smoke against the local staging configuration matched 78 OpenAPI operations and verified nine anonymous rejections. A separate seeded disposable PostgreSQL database returned 60 successful read responses with five concurrent clients per operation. The observed p95 was 171 ms for health, 28 ms for sign-in capabilities and 27 ms for authenticated catalog search. These measurements describe the local fixture rehearsal. [Pilot smoke and load procedure](operations.md#pilot-release-smoke-test)
- December 8, 2026. `pnpm generate:api` reproduced OpenAPI and the TypeScript client byte for byte. The API-only smoke matched all 78 published operations against the local API and confirmed `AUTH_REQUIRED` for nine anonymous requests, including both voice providers, catalog search, recommendations and basket strategies. The buyer contract lists the live routes and request states. [Buyer discovery requests](api/MOBILE_CONTRACT.md#buyer-discovery-requests) · [API smoke procedure](operations.md#pilot-release-smoke-test)
- December 8, 2026. Migration `010` adds indexes for the Phase 10 order and outbox summary and audit cursors. `pnpm check` passed all 32 tests. OpenAPI and the TypeScript client regenerated. `pnpm test:integration` passed 30 tests on fresh PostgreSQL 17.12, including all 77 published operations, role restrictions, queue states, audit pagination with new entries between pages and omission of legacy detail fields. `pnpm graphify:update` refreshed the code graph and a follow-up query resolved the two diagnostics handlers. [Operations diagnostics](operations.md#inspect-pilot-orders-and-queue-health)
- December 8, 2026. `pnpm check` passed all 29 tests. A fresh disposable PostgreSQL 17.12 database passed all 28 integration cases, including the existing 71-operation contract coverage and the updated spoken-quantity fixtures. A frozen offline pnpm install passed. OpenAPI and the TypeScript client regenerated byte for byte. `pnpm graphify:update` refreshed the local code graph, and a follow-up query resolved the voice parser, mobile review, recording and basket strategy modules. Staging and physical-device acceptance remain open.
- December 3, 2026. All 71 published API operations returned a successful response with the documented status and valid response schema on a fresh native PostgreSQL database. The 28 integration cases also verified the 49 role-scoped operations, buyer approval where required, malformed public requests, and one cancellation event and outbox job under concurrent requests. The Swagger suite exercised anonymous access for all 56 protected operations. Google, email delivery and voice transcription use test providers in the local suite. [API verification commands](api.md#verify-the-api)
- `pnpm check` passed 27 tests, the four Python ranking tests passed, and `pnpm build` passed. OpenAPI and the TypeScript client regenerated. The pilot smoke passed through the local production portal build and matched the full 71-operation document. [Pilot smoke procedure](operations.md#pilot-release-smoke-test)
- December 3, 2026 team handoff. A fresh PostgreSQL 17.12 database passed all 28 integration cases and verified successful response schemas for all 71 published operations. `pnpm check` passed 27 tests, and API generation reproduced both files byte for byte. The exported Postman requests and scripts passed a separate 27-call smoke on seeded PostgreSQL, including all three roles, COD checkout and replay, and supplier acceptance. The [team handoff package](team-handoff/2026-12-03/MORADK-Team-Handoff-2026-12-03.zip) includes the report, Postman collection and a blank local QA credential template.
- Next release work is to provision Live Test, run the release smoke against its deployed HTTPS origin and verify the approved provider sandboxes there. Confirm pilot stock quantities and allocation rules before Phase 8 split orders, and gather eligible delivered baskets before evaluating the Phase 13 and 14 models.

## Remaining backend work

| Priority | Open phases | Acceptance dependency |
| --- | --- | --- |
| Pilot release | 0, 3, 4, 9, 10, 11, 15 | Confirm pilot coverage, private document handling and COD procedures. Provision Live Test and verify provider sandboxes, operator access, queue alerts, device flows, load and off-host recovery. |
| Catalog and voice quality | 5, 12 | Review duplicate catalog records across products and decide how to handle variants that already have listings. Evaluate labeled Egyptian Arabic recordings and confirm the buyer flow on both phones. |
| Basket ranking and allocation | 6, 7, 8, 9 | Approve ranking weights and compare TOPSIS on representative baskets. Review shadow results and agree grouped fulfillment and post-acceptance cancellation before enabling split checkout. |
| Learned recommendations | 13, 14 | Collect eligible delivered orders, prepare the time splits, compare associations with popularity and evaluate XGBoost before shadow testing. |

Continue with the bilingual holdout benchmark, native review of the Sprint 6 comparison cards and Sprint 7 recording checks. After the mobile acceptance run, continue Sprint 5 with Live Test provisioning, then run the release smoke and pilot load checks against its HTTPS origin. Keep the Sprint 6 split-order implementation and Sprint 8 and 9 model training behind their listed dependencies.

The user accepted the initial voice-search flow on a physical phone. Continue Phase 7 with the address, quantity, background expiry and checkout checks while the broader Phase 12 accuracy and device checks remain open. Confirm the Phase 7 pilot weights before selecting a default strategy. [Buyer design system plan](design/moradk-mobile.md#buyer-design-system-plan)

See [API examples](api.md), [purchase decisions](adr/0001-first-purchase.md), [the account release plan](mobile-sign-in-plan.md), and [operations](operations.md).
