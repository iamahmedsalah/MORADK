# MORADK mobile API contract

All paths below are relative to `/api/v1`. The generated [OpenAPI contract](../../packages/contracts/openapi.json) describes the exact body, query, authorization and response schemas. Live means the API implements the route. App adoption is noted where a live route is still pending in the client.

| Area | Status | Endpoints |
| --- | --- | --- |
| Session | Live | `GET /auth/capabilities`, `GET /me`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` |
| Buyer registration | Live, configuration gated | `POST /auth/register/request`, `POST /auth/register/confirm` |
| Google | Live, configuration and device gated | `POST /auth/google/challenge`, `POST /auth/google/exchange`, `POST /auth/google/login`, `POST /auth/google/register`, `GET /auth/google/link`, `POST /auth/google/link`, `POST /auth/google/unlink` |
| Account recovery and deletion | Live, outbound email configuration required | `POST /auth/password-recovery`, `POST /auth/password-recovery/confirm`, `POST /account/deletion`, `POST /account/deletion/confirm` |
| Profile | Live for the current organization | `GET /organizations/current/profile`, `PUT /organizations/current/profile` |
| Buyer addresses | Live | `GET /delivery-zones`, `GET /organizations/current/addresses`, `POST /organizations/current/addresses`, `PUT /organizations/current/addresses/{id}`, `DELETE /organizations/current/addresses/{id}`, `PUT /organizations/current/addresses/{id}/default` |
| Catalog | Live | `GET /catalog/products`, `GET /catalog/products/{id}`, `GET /catalog/products/{id}/offers` |
| Catalog discovery and recommendations | Connected in the buyer app | `GET /catalog/search`, `GET /catalog/search/suggestions`, `GET /catalog/recommendations` |
| Comparison | Live | `POST /recommendations/compare`, `POST /recommendations/basket` |
| Hybrid strategies | Connected in Cart and Compare | `POST /recommendations/strategies` |
| Cart and checkout | Live | `GET /cart`, `PUT /cart/lines/{offerId}`, `POST /checkout/quotes`, `POST /orders` |
| Buyer orders | Live | `GET /orders`, `GET /orders/{id}`, `POST /orders/{id}/cancel` |
| Supplier catalog and offers | Live | `GET /supplier/catalog/variants`, `GET /supplier/offers`, `POST /supplier/offers`, `PUT /supplier/offers/{id}`, `PUT /supplier/offers/{id}/sku`, `PUT /supplier/offers/{id}/status` |
| Supplier delivery | Live | `GET /supplier/delivery-settings`, `PUT /supplier/delivery-settings` |
| Supplier orders | Live | `GET /supplier/orders`, `GET /supplier/orders/{id}`, `POST /supplier/orders/{id}/transitions` |
| Assisted search | Connected in the buyer catalog, device acceptance pending | `POST /catalog/voice-search`, `GET /catalog/voice-transcription`, `POST /catalog/voice-transcription` |
| Recommendation snapshots and selection | Connected in Cart and Compare | `GET /recommendations/{id}`, `POST /recommendations/{id}/feedback` |
| Cross-sell | Planned and data-dependent | `GET /recommendations/frequently-bought-together` |
| Private documents, warehouses and split checkout | Planned | Routes depend on the approval, data-retention and multi-supplier decisions. |

The live authorization identifies the active organization from the session. Checkout creation uses `Idempotency-Key`. Live lists expose `limit`, `offset` and `nextOffset`. Read the stable error `code` with optional `details`, and use the `X-Request-Id` header to correlate logs. Existing money fields ending in `Minor` are integer piastres. The new strategies route returns decimal EGP strings.

For strategies, pass the active `addressId`, a boolean `allowMultipleSuppliers` and optional `strategy` for preselection. The cart supplies the exact variant and pack inputs. Handle all four records by `strategy` and use `available` before rendering amounts. Refresh stale results using `snapshotExpiresAt` and compare `cartRevision` to the current cart. When all options are unavailable, the expiry and ID are `null`. When a buyer confirms a result, send its `strategy` to the feedback route. A retry of the same choice is safe. Checkout still creates and revalidates its own quote. [Strategy example and limitations](../api.md#compare-basket-strategies) · [Phased rollout](../recommendation-phases.md)

## Verify voice search and basket strategies

The buyer tabs are **Home**, **Departments**, **Cart**, **Orders** and **Account**. Home and Departments share the catalog search and voice entry. Search suggestions use the same catalog as Arabic transcript review. The home shelf and product detail call `GET /catalog/recommendations` for an owned delivery address. Each item carries an explanation and an eligible offer preview. The cart loads its available strategies when the address and cart revision are known. An explicit choice records feedback.

Run `pnpm dev:phone` from the workspace root and open the QR code on a phone connected to the same private Wi-Fi. Sign in as an approved buyer. Configure the server key for each speech service you want to try. Enter text directly to verify the catalog review independently. Use a fresh native development build for release acceptance. [Phone setup](../../README.md#physical-phone-on-wi-fi) · [Demo accounts](../../README.md#demo-accounts) · [Transcription setup](../api.md#enable-deepgram-and-groq-in-expo)

1. Open **Voice search** from **Home** or **Departments**. Deny microphone access and verify that text entry and search still work. Then allow it and record `عايز إتنين كرتونة زيت عباد الشمس وتلات أكياس أرز مصري`. Check that stopping returns editable text and that a recording ends automatically at 15 seconds. Leaving the app during capture should discard the recording.
2. Search the editable text. Correct a missing or ambiguous match, choose the product, select a supplier offer and change its pack quantity. Check the cart before and after **Confirm quantity and add to cart**. The confirmed write uses the chosen offer, exact pack count and existing supplier-replacement prompt.
3. In **Cart**, select a saved address and wait for strategies to load. Verify payable total, delivery charge, days and the reason on each unavailable option. Save an available preference and verify that the cart still contains the selected quantities. Change the address or a cart quantity and check that strategies refresh. After snapshot expiry, verify that the old choices disappear and use **Compare basket strategies** to refresh them.
4. Repeat in Arabic and English on both phones. Check candidate names with mixed scripts, transcript editing while the keyboard is open, and the order of controls in the screen reader.
5. Enable both cloud keys on the test API and reopen **Voice search**. Verify the individual **Record with Deepgram** and **Record with Groq** buttons. In the Expo development session, open **Voice Recognition Lab**, record and play one clip, then send that clip to both services. Compare the editable text, processing time and audio length. Check both Egyptian Arabic and Arabic-plus-English modes with Deepgram and confirm the clip is discarded on backgrounding. [Cloud setup](../api.md#enable-deepgram-and-groq-in-expo)
