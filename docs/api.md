# Phase A API examples

The generated [OpenAPI contract](../packages/contracts/openapi.json) documents the full request and response schemas. The server exposes the same document at `GET /api/v1/openapi.json`. `pnpm dev` and `pnpm dev:phone` regenerate the contract and TypeScript client when the backend changes, then run the checks, including the test comparing the live contract with the generated spec. Use `pnpm run generate:api` for a one-time refresh.

## Try a request in Swagger

Open [Swagger on the Docker stack](http://127.0.0.1:8080/api/v1/docs) or [Swagger on the host-run API](http://127.0.0.1:4000/api/v1/docs). The interactive UI is available when `APP_ENV=local`.

With `pnpm dev` or `pnpm dev:phone`, look for `swaggerUrl` in the `api.started` line. It uses the API's listening port. Preview, staging and production omit the field and return HTTP 404 for Swagger UI.

1. Under `POST /auth/login`, select **Try it out** and use the seeded buyer example.
2. Copy the response's `accessToken`, select **Authorize**, and paste the token as provided. Swagger adds the bearer scheme.
3. Try `GET /me` to confirm the active organization, then use the catalog or order endpoints.

Swagger requests use the same API and access rules as the buyer app. Executing a write changes the local demo database. Browser reload clears Swagger's authorization.

## Verify the API

`pnpm check` compares the served OpenAPI document with the generated contract and verifies anonymous rejection across all protected operations. `pnpm run test:integration` uses a fresh PostgreSQL database configured by `TEST_DATABASE_URL`. A successful HTTP response with the documented status and schema is required for every published operation. The run also exercises role restrictions, buyer approval and cross-organization access. [Database setup](operations.md#development-and-live-test-databases)

To verify the portal proxy, API health and full served contract on a running build, use the [pilot smoke command](operations.md#pilot-release-smoke-test).

## Compare basket strategies

An approved buyer can call `POST /api/v1/recommendations/strategies` using the exact variants and sale packs already in their cart.

```json
{
  "addressId": "90000000-0000-4000-8000-000000000001",
  "allowMultipleSuppliers": false,
  "strategy": "fastest"
}
```

The API returns one entry each for `lowest_total_cost`, `fastest`, `balanced` and `best_combination`. `strategy` preselects the caller's view and has no effect on eligibility. With splitting off, Cheapest minimizes the EGP total payable including delivery. Fastest minimizes the supplier's configured delivery days and breaks ties by delivered cost and supplier ID. The available entries use the same price and eligibility rules as `/recommendations/basket`. `listedUnitPrice` is the listed price per sale pack. `lineTotal` and `totalProductCost` include applicable item tax, and `totalCost` includes delivery.

An unavailable entry includes `unavailableReason` and no monetary amounts. Balanced uses an explicitly configured weighted policy. Best Combination requires a multi-supplier request and the Phase 8 solver. Both flag values preserve eligible single-supplier results. With `allowMultipleSuppliers=true`, only the split option returns `OPTIMIZATION_UNAVAILABLE` until the solver is enabled. With `false`, it reports `MULTI_SUPPLIER_DISABLED`. A valid single-supplier result can therefore produce a saved recommendation in either mode. Checkout still revalidates through the existing quote flow. [Hybrid rollout](recommendation-phases.md)

### Read a saved result and record a selection

Apply migration `008` with `pnpm migrate` before starting this API and worker version locally.

When at least one entry is available, the API returns `recommendationId`, `cartRevision`, `generatedAt`, and `snapshotExpiresAt`. The expiry is the earliest selected candidate deadline, capped at ten minutes. When every entry is unavailable, the ID and expiry are `null`. Saved prices and policy metadata stay fixed for that recommendation. The worker deletes expired snapshots and their selections in bounded batches.

- `GET /api/v1/recommendations/{id}` reads the snapshot for the buyer organization that created it. It returns `410 RECOMMENDATION_EXPIRED` after expiry until pruning, and `404 RECOMMENDATION_NOT_FOUND` for a missing or other buyer's ID.
- `POST /api/v1/recommendations/{id}/feedback` accepts `{"strategy":"fastest"}`. First selection records the available strategy and `selectedAt`. Repeating that choice returns the original timestamp. Attempting to replace it returns `409 RECOMMENDATION_ALREADY_SELECTED`. An unavailable strategy gives `422 RECOMMENDATION_STRATEGY_UNAVAILABLE`. A cart revision change, archived address or different delivery zone gives `409 RECOMMENDATION_INPUT_CHANGED` before a new selection.
- Creating a recommendation or recording selection leaves the cart and orders untouched. Changing the cart or purchasing still uses the existing cart and quote flow.

### Enable the local weighted fallback

`RECOMMENDATION_RANKING_POLICY` accepts JSON with a `version`, `costWeightBps` and `deliveryWeightBps`. Both weights must be positive integers that total 10,000. Set it in the API process environment or `.env`, then restart the API. Keep it empty to leave Balanced unavailable. New Balanced snapshots include the applied basis points in `rankingWeights`. Older snapshots keep their original `rankingPolicyVersion` and can omit `rankingWeights`. The sample below is for local verification.

```powershell
$env:RECOMMENDATION_RANKING_POLICY = '{"version":"local-test-v1","costWeightBps":4000,"deliveryWeightBps":6000}'
pnpm dev
```

The fallback minimizes the weighted normalized cost and delivery penalties for eligible single suppliers. Equal criteria contribute zero penalty, and ties follow delivered cost, delivery days and supplier ID. Balanced can still show a single supplier when a multi-supplier comparison was requested. Its result reports `rankingMethod: "weighted"`, the policy version and `fallbackUsed: true`. Use a new version when changing the weights.

### Compare TOPSIS locally

With Python 3.12–3.14 and `uv` installed, run the loopback ranking service from the workspace root.

```powershell
pnpm run ranking:dev
```

In the API terminal, set both of the following before starting `pnpm dev`. The weights are for local testing.

```powershell
$env:RECOMMENDATION_RANKING_POLICY = '{"version":"local-test-v1","costWeightBps":4000,"deliveryWeightBps":6000}'
$env:RECOMMENDATION_TOPSIS_PORT = '4101'
pnpm dev
```

Request basket strategies with an approved demo buyer and a basket that at least two eligible suppliers fully cover. The API logs `recommendations.topsis_shadow` with `agree` or `differ`. A stopped provider produces `unavailable` and Balanced still returns the weighted result. The public Swagger and generated SDK use the same strategy contract. `pnpm run test:ranking` runs the Python suite, and the development watcher reruns it after ranking source or lockfile saves.

## Review a voice-search transcript

The text search API at `GET /api/v1/catalog/search` ranks matches from product names, aliases, brands, variants and barcodes. It accepts `search`, `categoryId`, `brandId`, `saleUnit`, `addressId`, `availableOnly`, `limit` and `offset`. A result may include an offer preview with its minimum packs and tax basis. Calculate exact delivered totals through the existing recommendation and checkout endpoints. `GET /api/v1/catalog/search/suggestions` returns category and brand choices and up to six product suggestions when `search` is supplied.

Use `POST /api/v1/catalog/voice-search` as an approved buyer. In Swagger, select **Try it out** with the following text from the demo catalog.

```json
{
  "transcript": "عايز ٢ كرتونة زيت عباد الشمس و٣ أكياس أرز مصري"
}
```

The API accepts up to 400 characters and 10 lines. Separate products with a newline, comma, semicolon, or the Arabic conjunction `و` followed by digits or a recognized spoken quantity and pack description. Start each line with an optional whole-number quantity and pack description. It recognizes Western, Arabic-Indic and Eastern Arabic-Indic digits, along with common Egyptian Arabic quantity words from one to ten before a known pack description, as in `اتنين كرتونة زيت عباد الشمس وتلات أكياس أرز مصري`. A quantity the parser cannot confirm is returned as `null`.

The example returns candidates for sunflower oil and Egyptian rice, with quantities 2 and 3. The response preserves line order and marks each line `matched`, `ambiguous` or `not_found`. Matching prioritizes active product names and aliases. When only a close match is found, the line also carries `matchType: "approximate"`. Each line has up to five candidates. The buyer still needs to choose a variant and supplier offer and confirm the amount before adding it to their cart. The endpoint reads the catalog without writing to the cart or orders.

### Enable Deepgram and Groq in Expo

Add a key for each provider you want to use in the root server `.env`, then restart `pnpm dev:phone`. An empty key keeps that provider unavailable. Each button sends audio only to the provider named on it. Keep credentials on the API server and rotate any key shared in a message or source file. [Deepgram setup](https://developers.deepgram.com/docs/pre-recorded-audio) · [Groq transcription](https://console.groq.com/docs/speech-to-text)

```dotenv
DEEPGRAM_API_KEY=
GROQ_API_KEY=
# Optional usage estimates based on the selected account and model rates
DEEPGRAM_STT_USD_PER_HOUR=
GROQ_STT_USD_PER_HOUR=
```

The approved-buyer `GET /api/v1/catalog/voice-transcription` returns `deepgramEnabled` and `groqEnabled`. `POST` to the same path takes a required `provider`, optional `mode`, and a raw WAV body. Use `deepgram` with `egyptian_arabic` (the default) for Nova-3 `ar-EG` or `multilingual` for Arabic and English hints. `groq` uses hosted Whisper Large V3 in Arabic. Expo already produces validated 16 kHz mono PCM WAV up to 15 seconds. Both providers return an editable transcript, processing and audio duration, and any available confidence and detected language. Set optional hourly rates to show estimated USD usage. Groq estimates use its ten-second billing minimum. Deepgram publishes introductory account credit and Groq publishes free-plan rate limits. [Nova-3 language support](https://developers.deepgram.com/docs/models-languages-overview) · [Deepgram pricing](https://deepgram.com/pricing) · [Groq rate limits](https://console.groq.com/docs/rate-limits)

```powershell
curl.exe --request POST 'http://127.0.0.1:4000/api/v1/catalog/voice-transcription?provider=deepgram&mode=egyptian_arabic' `
  --header "Authorization: Bearer $env:MORADK_ACCESS_TOKEN" `
  --header 'Content-Type: audio/wav' --data-binary '@sample.wav'
```

An Expo development session includes **Voice Recognition Lab** on the voice search screen. Record once there, play the clip if needed, then choose either service or compare the same clip with both. The app deletes the temporary playback file when leaving the lab and clears the clip on backgrounding. Buyer search passes the edited text to the existing catalog matching endpoint. Review the suggested packaging, size, product and pack quantity before selecting an offer.

| Provider | Recognition setup | Usage comparison |
| --- | --- | --- |
| Deepgram Nova-3 | Egyptian Arabic or Arabic and English hints, with a bounded set of public catalog terms | Introductory credit. Estimates use the clip duration and the configured account rate. |
| Groq Whisper Large V3 | General Arabic with Egyptian retail vocabulary in the prompt | Free-plan limits. Estimates use the configured rate and a minimum of ten seconds per clip. |

The local test suite uses mocked provider responses. Egyptian accuracy, correction rate and live latency need a run on consented recordings and live credentials.

### Evaluate Egyptian Arabic voice search

Use a consented fixture buyer and a loopback MORADK API. Set `MORADK_VOICE_ACCESS_TOKEN` to the buyer token and `MORADK_VOICE_API_ORIGIN` if the API uses a port other than 4000. The evaluator uses the configured API for provider requests and keeps the cloud keys on that server. Create a JSON manifest with `profiles` and `clips`. Each profile has an `id`, an `engine` of `deepgram` or `groq`, and an optional `mode` for Deepgram. Each clip has `speaker`, `split` (`dev` or `test`), `file` relative to the manifest directory, `transcript`, `items` with catalog `productId`, positive `quantity` and pack `unit`, and explicit `consentCloud: true`. Keep speakers exclusive to a split and recordings outside Git.

```powershell
pnpm voice:evaluate D:\qa-audio\manifest.json --allow-cloud
```

Add `--dev` for tuning. The aggregate report includes word error rate, product recall at five, exact quantities and units, empty or failed requests, p50 and p95 of successful transcription calls, and estimated cost for clips with configured rates. The report omits recordings and transcripts. For each provider, the API allows 30 valid requests per user in a 15-minute window. Run larger evaluation batches across separate time windows. Compare real accuracy on labeled Egyptian Arabic clips with shop noise and mixed-language product names before choosing a default.

### Preview a supplier catalog import

An admin can send up to 20 canonical product rows to `POST /api/v1/admin/catalog/products/import/preview`. Use the same JSON rows as the existing import endpoint. Preview exercises the real product and variant validation, flags collisions within the batch, and rolls the transaction back. Review each result before submitting the approved rows to `POST /api/v1/admin/catalog/products/import`. Product rows accept the optional `nameEn` label.

## Register a buyer

Read `GET /api/v1/auth/capabilities` to discover the methods configured on this API. For email signup, `POST /api/v1/auth/register/request` accepts an email and acknowledges the request uniformly. The worker sends a code to eligible addresses. Submit the code, the same email, contact name, business name, organization slug, and password to `POST /api/v1/auth/register/confirm`. The code expires after 15 minutes and is consumed when the new account and its pending business are created. Google signup uses the existing Google exchange and registration operations.

## Recover or delete an account

| Operation | Endpoint | Input |
| --- | --- | --- |
| Request recovery | `POST /api/v1/auth/password-recovery` | Account `email` |
| Set a new password | `POST /api/v1/auth/password-recovery/confirm` | Email `code` and new `password` |
| Request buyer deletion from the web | `POST /api/v1/auth/account-deletion` | Account `email` |
| Confirm buyer deletion from the web | `POST /api/v1/auth/account-deletion/confirm` | Email `code` |
| Request buyer deletion from the app | `POST /api/v1/account/deletion` | Buyer bearer token |
| Confirm buyer deletion from the app | `POST /api/v1/account/deletion/confirm` | Same buyer bearer token and email `code` |
| Inspect the account email queue | `GET /api/v1/admin/account-email` | Platform admin bearer token |

Request endpoints use the same `200` response for eligible and unknown accounts. An emailed code is bound to one purpose and expires after 15 minutes. Verify it in the body of the confirmation request. A new password takes 12–128 characters. Each successful confirmation revokes all sessions for that account. Requests return `ACCOUNT_EMAIL_UNAVAILABLE` when mail configuration is missing. Every API response carries a server-generated `X-Request-Id` for tracing.

## Compare delivered prices

Use `POST /api/v1/recommendations/compare` with a bearer token for an approved buyer. Use an address from `GET /api/v1/organizations/current/addresses` and a `variantId` from the catalog offers. The example compares 24 one-litre bottles at the Dokki demo address.

```json
{
  "addressId": "90000000-0000-4000-8000-000000000001",
  "variantId": "60000000-0000-4000-8000-000000000001",
  "baseUnits": 24
}
```

`baseUnits` counts individual items of the chosen variant. The API converts that quantity into exact supplier sale packs and applies tiers, tax, supplier minimums, and delivery charges. Each option includes the applicable pack price, EGP totals in piastres, delivery days, the offer version, and the earlier of the offer and availability deadlines. The API ranks up to 10 options by payable total, delivery days, then offer ID.

An address outside the buyer organization returns `404 ADDRESS_NOT_FOUND`. If no offer is eligible for the exact quantity at that address, the API returns `200` with an empty `options` array. Use the chosen `offerId` and `packs` to update the cart before requesting a checkout quote. The comparison leaves the cart untouched, and availability is subject to supplier confirmation.

## Compare a complete basket

With an approved buyer session and a populated cart, call `POST /api/v1/recommendations/basket` with `{"addressId":"90000000-0000-4000-8000-000000000001"}`. Use an active delivery address belonging to the buyer. The response includes the address, cart revision, comparison timestamp and up to ten options, ordered by payable total, delivery days and supplier ID.

Each option covers every cart line from one supplier with the same variant, sale unit, pack size and pack count. Each basket uses checkout pricing for tiered prices, tax, minimum subtotal and shipping. An option's deadline is the first expiry among its offers. If no supplier can fulfill every line and meet the pricing and delivery rules, `options` is empty. An empty cart returns `409 CART_EMPTY`. A missing, archived or foreign address returns `404 ADDRESS_NOT_FOUND`.

The operation reads the cart and returns priced alternatives. Request a fresh checkout quote for the cart the buyer intends to place. Availability is subject to supplier confirmation.

## Manage catalog products and supplier offers

| Operation | Endpoint | Access |
| --- | --- | --- |
| Create a product with aliases and variants | `POST /api/v1/admin/catalog/products` | Platform admin |
| Archive or reactivate a product | `PUT /api/v1/admin/catalog/products/{id}/status` | Platform admin |
| Find active variants by product, brand, alias or variant name | `GET /api/v1/supplier/catalog/variants?search=...` | Approved supplier |
| Create a listing for an active variant | `POST /api/v1/supplier/offers` | Approved supplier with sales terms |
| Update price tiers, pack rules and availability | `PUT /api/v1/supplier/offers/{id}` | Offer owner |
| Pause or resume a listing | `PUT /api/v1/supplier/offers/{id}/status` | Offer owner |

Product creation accepts `name`, `brand`, `category`, `aliases`, and `variants`. Each variant includes a `name`, a catalog `baseUnit` such as `L`, and positive decimal `baseSize` as a string. Both status endpoints accept `{ "active": false }` to hide an item. A paused offer stays in its supplier's list with `active: false`.

New offers use a catalog `variantId` and specify `saleUnit`, `unitsPerPack`, `minimumPacks`, `incrementPacks`, `taxBasisPoints`, `taxIncluded`, `available` and `tiers`. The first tier starts at the minimum quantity, and later tiers follow the pack increment. The duplicate check treats supplier, variant, sale unit, and units per pack as the listing identity.

### Moderate variants and assign identifiers

| Operation | Endpoint | Access |
| --- | --- | --- |
| List or add variants for a product | `GET`, `POST /api/v1/admin/catalog/products/{id}/variants` | Platform admin |
| Edit a variant | `PUT /api/v1/admin/catalog/variants/{id}` | Platform admin |
| Resolve a duplicate variant | `POST /api/v1/admin/catalog/variants/{id}/merge` | Platform admin |
| Find active variants by exact barcode | `GET /api/v1/supplier/catalog/variants?gtin=036000291452` | Approved supplier |
| Assign or clear a supplier SKU | `PUT /api/v1/supplier/offers/{id}/sku` | Offer owner |

Variant writes accept `name`, `baseUnit`, `baseSize` as decimal text, and an optional `gtin` string. Digit lengths 8, 12, 13 and 14 are supported. The API verifies the GS1 check digit and stores new barcode values as 14 digits with leading zeroes. Use `gtin: null` to clear the value. An omitted `gtin` preserves it during edits. Equivalent barcode values return `GTIN_ALREADY_EXISTS` with the conflicting IDs for admin review. [GS1 GTIN formatting](https://support.gs1.org/support/solutions/articles/43000734355-what-is-the-required-format-of-gtin-in-gs1-edi-standards-)

Review the source and target and send `{ "targetVariantId": "<UUID>", "reason": "Verified the same package" }` to merge an unused duplicate into a variant of the same product, base unit and size. The source remains visible in the admin list with `mergedIntoId` and leaves supplier lookup. The API can transfer the source barcode to the target and rejects conflicting barcodes. Sources with any supplier listing require separate review, even if the listing is paused. Base pack changes on listed variants and variants that received a merge return `VARIANT_PACK_IN_USE` to preserve pack identity.

Include `supplierSku` when creating or importing an offer, or send `{ "supplierSku": "CASE-24" }` to the SKU endpoint. Each supplier's codes are trimmed, stored in uppercase and unique within that supplier. Supply `null` to clear a code. The SKU endpoint leaves pricing and offer availability intact. SKU codes appear only in the supplier's own offer management responses.

### Import products or supplier listings

Admins use `POST /api/v1/admin/catalog/products/import`. Suppliers use `POST /api/v1/supplier/offers/import` with the same shape as one ordinary offer per row, including an existing `variantId`. Each request accepts 1–20 rows within the API's 32 KB JSON limit. For a product import, send a body such as:

```json
{
  "rows": [
    {
      "name": "Pilot juice",
      "brand": "Pilot brand",
      "category": "Drinks",
      "aliases": ["عصير تجريبي"],
      "variants": [{ "name": "One litre", "baseUnit": "L", "baseSize": "1" }]
    }
  ]
}
```

The response preserves input order and uses one-based row numbers. A committed row returns `status: "imported"` and `id`. A rejected row returns `status: "rejected"` and a stable `code`, with `fields` for schema violations. Valid rows commit independently. Retry failed rows after correcting them. Replaying a committed row returns a duplicate conflict without updating the existing product or listing. If an unexpected failure interrupts a batch, earlier committed rows remain available through the normal catalog and supplier APIs.

## Manage business setup and delivery

| Operation | Endpoint | Access |
| --- | --- | --- |
| Read or replace the business name and contacts | `GET`, `PUT /api/v1/organizations/current/profile` | Approved buyer or supplier |
| List configured zone codes | `GET /api/v1/delivery-zones` | Approved buyer or supplier |
| List or add active delivery addresses | `GET`, `POST /api/v1/organizations/current/addresses` | Approved buyer |
| Edit or archive an address | `PUT`, `DELETE /api/v1/organizations/current/addresses/{id}` | Address owner |
| Select the default address | `PUT /api/v1/organizations/current/addresses/{id}/default` | Address owner |
| Read or replace the order minimum and delivery coverage | `GET`, `PUT /api/v1/supplier/delivery-settings` | Approved supplier |

Profile updates accept `name`, `contactEmail`, and `contactPhone`. Use `null` to clear a contact field. The session identifies the business. Contacts are available through the current-business profile, and approval decisions use the separate admin endpoint.

The first active address becomes the default. Address lists return it first and include `isDefault`. Archiving a default promotes the next active address by label and ID. Archived addresses are unavailable for new quotes and comparison. Accepted orders keep the delivery snapshot used at checkout.

The supplier `PUT` replaces the entire settings resource. The example sets an EGP 500 order minimum, EGP 45 delivery to Dokki within two days, and free shipping from EGP 2,500. All amounts are in piastres. Use `null` for no free-shipping threshold and `zones: []` to stop offering delivery. An unconfigured supplier reads back `minimumSubtotalMinor: null` and an empty zone list. Changes apply to future quotes and comparison, and order placement revalidates outstanding quotes against the latest settings.

```json
{
  "minimumSubtotalMinor": 50000,
  "zones": [
    { "zoneCode": "dokki", "shippingMinor": 4500, "freeShippingFromMinor": 250000, "deliveryDays": 2 }
  ]
}
```

## Inspect pilot operations and audit events

Both endpoints require a platform administrator session.

- `GET /api/v1/admin/operations/summary?hours=24` accepts an order window of 1 to 168 hours. The response gives the current state of orders created within the window and queue counts at `observedAt`. `oldestReadyAt` is the earliest due time of a pending job ready to run, or `null` when the ready queue is empty. Use `/admin/account-email` for the separate account email queue.
- `GET /api/v1/admin/audit-events?action=catalog.variant_merged&limit=25` returns the actor, organization and subject IDs, action and timestamp. The list exposes event metadata only. Add `subjectId` to narrow results. Pass `nextBefore` as `before` with the same filters to page toward older entries. Audit event IDs and cursors are decimal strings.

[Pilot queue and event checks](operations.md#inspect-pilot-orders-and-queue-health)

## Complete one purchase

Run these PowerShell snippets against the seeded local Docker stack. Set the base to `http://127.0.0.1:4000/api/v1` when running the API directly.

```powershell
$base = 'http://127.0.0.1:8080/api/v1'

function Login-Moradk($email, $organization) {
    Invoke-RestMethod -Method Post -Uri "$base/auth/login" -ContentType 'application/json' -Body (@{
        email = $email
        organization = $organization
        password = 'MoradkLocal!2026'
    } | ConvertTo-Json)
}

$buyer = Login-Moradk 'buyer@moradk.test' 'dokki-market'
$headers = @{ Authorization = "Bearer $($buyer.accessToken)" }
$address = (Invoke-RestMethod -Uri "$base/organizations/current/addresses" -Headers $headers)[0]
$products = Invoke-RestMethod -Uri "$base/catalog/products?search=sunflower" -Headers $headers
$offers = Invoke-RestMethod -Uri "$base/catalog/products/$($products.items[0].id)/offers?addressId=$($address.id)" -Headers $headers
$offer = $offers.items | Where-Object { $_.unitsPerPack -eq 12 -and $_.baseSize -eq '1.000' } | Select-Object -First 1

Invoke-RestMethod -Method Put -Uri "$base/cart/lines/$($offer.id)" -Headers $headers -ContentType 'application/json' -Body '{"packs":2}' | Out-Null
$quote = Invoke-RestMethod -Method Post -Uri "$base/checkout/quotes" -Headers $headers -ContentType 'application/json' -Body (@{
    addressId = $address.id
} | ConvertTo-Json)
$quote.snapshot.totals

$orderBody = @{ quoteId = $quote.id } | ConvertTo-Json
$orderHeaders = $headers + @{ 'Idempotency-Key' = "order:$($quote.id)" }
$order = Invoke-RestMethod -Method Post -Uri "$base/orders" -Headers $orderHeaders -ContentType 'application/json' -Body $orderBody
$order.id

$supplier = Login-Moradk 'supplier@moradk.test' 'nile-wholesale'
$supplierHeaders = @{ Authorization = "Bearer $($supplier.accessToken)" }
Invoke-RestMethod -Method Post -Uri "$base/supplier/orders/$($order.id)/transitions" -Headers $supplierHeaders -ContentType 'application/json' -Body '{"state":"accepted"}' | Out-Null
Invoke-RestMethod -Uri "$base/orders/$($order.id)" -Headers $headers
```

The quote shows `232500` minor units. Replaying the same order request and key returns the same initial order response. Query the order detail endpoint for the current status. A different body with the same key returns `409 IDEMPOTENCY_MISMATCH`.

Collection endpoints document `limit` and `offset`. An absent limit defaults to 25. Use the returned `nextOffset` to load the next page. Object identifiers for another organization's addresses, quotes, offers under management, and orders return a scoped 404.

Commercial errors return a JSON object with a stable `code`. Expired quotes and changed prices require a new quote and explicit buyer confirmation. Cart line quantity zero removes a line. Replacing a cart's supplier requires sending `replaceSupplier: true` after buyer confirmation.

## Stock holds and allocation shadow

Apply migration 011 to the intended development database with `pnpm build:api` then `pnpm migrate`. Use a fresh disposable database for integration tests. Restart the API and worker together. A rollback to code without stock enforcement requires pausing counted checkout and reconciling open holds first.

Supplier offer create and replace accept optional integer `stockPacks` (0–1,000,000,000). Report on-hand sale packs including temporary holds and excluding already placed orders. Omission preserves the count. The supplier offer list returns null for legacy confirmation-only stock. Updating below active holds returns HTTP 409 `STOCK_BELOW_HELD`. A new successful quote replaces this buyer's earlier holds. Insufficient stock returns 409 `AVAILABILITY_STALE`. Refresh the quote after a business refusal. An idempotent retry of a completed checkout consumes no extra stock.

For a local shadow run, start `pnpm ranking:dev` and set `RECOMMENDATION_ALLOCATION_PORT` to 4101 for the API before starting it. Use a buyer cart with counted eligible offers and set `allowMultipleSuppliers` to true. Python receives anonymous line and supplier indices, integer prices and terms. The API compares the returned indices with an exhaustive local result. The structured event `recommendations.allocation_shadow` reports outcome, fallback use, version and duration. Unset the port and restart the API to stop shadow comparisons. The checkout route still places a single supplier order.
