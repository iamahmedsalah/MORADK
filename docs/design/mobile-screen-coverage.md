# MORADK Soft Glass screen coverage

The 53 drawings in the supplied Soft Glass export map to the following native screens, layouts, and states. **Live** uses the existing app and API. **Preview** opens under **Screen preview** with local, synthetic interactions. **Variant** uses the same screen in a different language or theme. No device checks are marked complete here.

For the preview, set `EXPO_PUBLIC_UI_PREVIEW=true` in `apps/mobile/.env`. Run `pnpm mobile:preview` from the workspace root and scan its QR code in Expo Go. Open **Screen preview** on Welcome or from Account. To verify live screens on a phone, use the local database fixtures and a phone-reachable API address. [Phone setup](../../README.md#physical-phone-on-wi-fi)

| Drawing | Location in the app | Mode |
| --- | --- | --- |
| AddressForm | Account → Delivery addresses → Add or edit | Live |
| Addresses | Account → Delivery addresses | Live |
| Basket | Compare → change quantities and select an address | Live |
| Cart | Products → Cart | Live |
| Checkout | Cart → Calculate total. Also available offline via Screen preview → Product to checkout | Live |
| Compare | Compare → Compare basket totals, or Product details → pick variant | Live |
| CompareAll | Screen preview → Comparison strategies → Review offer. Compare the three single-supplier offers. Split checkout remains deferred. | Preview |
| CompareDark | Compare with dark appearance | Variant |
| CompareEn | Compare with English selected | Variant |
| Conflict | Checkout → quote, offer, or availability conflict | Live |
| DInventory | Screen preview → Stock quantities. Supplier offers also supports live availability. | Preview |
| DOfferForm | Supplier → Offers → New offer or Edit offer | Live |
| DOffers | Supplier → Offers | Live |
| DOrderDetail | Supplier → Incoming orders → Order details | Live |
| DOrders | Supplier → Incoming orders | Live |
| DOrdersDark | Incoming orders with dark appearance | Variant |
| DPrice | Supplier → Offers → Edit price | Live |
| DProfile | Supplier → Account → Edit business profile | Live |
| DReject | Supplier order in Awaiting supplier → Reject order | Live |
| DStatus | Supplier order → Update status | Live |
| DWarehouses | Screen preview → Warehouses and documents | Preview |
| DZoneForm | Supplier → Delivery zones → Add or edit zone | Live |
| DZones | Supplier → Delivery zones | Live |
| Empty | Product, order, offer, and cart empty states. Reproduce under Soft Glass components. | Live |
| Feedback | Screen preview → Send feedback | Preview |
| Forgot | Sign in → Forgot password | Live |
| HomeDark | Buyer Products with dark appearance | Variant |
| HomeEn | Buyer Products with English selected | Variant |
| Infeasible | No eligible suppliers in Compare. Reproduce under Comparison strategies → Outside delivery area. | Live |
| Kit | Screen preview → Soft Glass components in light appearance | Preview |
| KitDark | Soft Glass components in dark appearance | Variant |
| Loading | Startup and signup options use the centered SVG. Lists use skeletons. | Live |
| Login | Welcome → Sign in | Live |
| Main | Buyer Products with delivery address, search, categories, and product tiles | Live |
| Match | Product details → pick a variant. Sample transcript matching is in Screen preview. | Live |
| Offline | Unreachable API → retry panel. Reproduce under Soft Glass components. | Live |
| OrderDetail | Buyer Orders → Order details | Live |
| Orders | Buyer Orders | Live |
| Pending | Pending buyer account after sign-in or registration | Live |
| ProductDetail | Products → Product details. Try sample quantities under Screen preview → Product to checkout. | Live |
| Profile | Buyer Account → Edit business profile | Live |
| Register | Welcome → Create account. Distributor registration is available in Screen preview. | Live |
| Rejected | Sign in with a business whose approval is rejected | Live |
| Reset | Password recovery → enter received code and new password | Live |
| Results | Products → submit a search | Live |
| Statuses | Buyer and supplier orders. All badges appear in the Soft Glass components preview. | Live |
| Success | Checkout → confirmed order | Live |
| Suspended | Screen preview → Account suspended | Preview |
| Verify | Screen preview → Distributor signup and verification → Documents | Preview |
| Voice | Products → Voice search → Record your list. The sample recording remains available in Screen preview. | Live, device acceptance pending |
| VoiceReview | Products → Voice search → Find products → select a product and confirm the offer quantity | Live, device acceptance pending |
| Welcome | Finish or skip the introduction | Live |
| WelcomeEn | Welcome with English selected | Variant |

## Device acceptance

- Compare the dark login surface with the phone report. At 360 and 390 logical pixels, enter credentials with the keyboard open and with large text. Inspect both text directions, password visibility, and back navigation.
- Open signup with a slow or unavailable API. Verify a centered 112 dp loader, an accessible status, and retry or return after the capabilities request times out. Test Reduce Motion at startup and on the signup screen.
- Use a local approved buyer to search, compare an exact quantity, manage addresses, place COD, and open the order timeline. Force a conflict by changing an offer after quoting and double tap confirmation. Verify a single order and no success screen for a failed request.
- Use a local supplier to edit an offer, change price and availability, edit a delivery zone, and advance or reject an assigned order. Sign out and sign in as a different role and organization. Check that the previous role and its data cannot be reached by back navigation or deep link.
- Exercise the preview flows with the API stopped. Verify both native exports exclude the synthetic fixture marker and protect preview navigation. Record device, locale, theme, build and observed outcome, including TalkBack or VoiceOver. Mark provider and native checks only after they are exercised.
