# MORADK mobile design

Use the [Soft Glass reference](soft-glass.md) and the [MORADK Mobile — Soft Glass Figma file](https://www.figma.com/design/oaFReFgIbEZWHfPGutHqIB) with the choices implemented in the mobile theme and locale providers. The brand sources are the [supplied SVG](source/MORADK.svg) and [supplied image](source/MORADK-%20indde%20icon.jpg). The app sources its launcher icon and Android adaptive layers from `apps/mobile/assets/brand/`. The in-app header pairs the box mark with the live label **مورادك** or **MORADK**. Keep the mark's orientation in either language.

## Surfaces and interaction

Use the light and dark semantic tokens in [the theme](../../apps/mobile/src/theme.tsx). Raised navigation uses blur on iOS and Android 12 or later. Cards use tinted surfaces. Use the solid palette when iOS Reduce Transparency is enabled or when Android blur is unavailable. Keep normal text readable against the tinted background. Use the Cairo assets already registered by the buyer screen. Allow labels to wrap and make primary controls at least 48 logical units high.

Use named [Lucide icons](../../apps/mobile/src/icons.tsx) in the tab bar and for recognizable actions. Keep visible labels for navigation, account, and checkout actions. Hide decorative icons from assistive technology when the parent already announces the label. Mirror back and forward controls in RTL and preserve the MORADK mark's orientation. The [SVG loading mark](../../apps/mobile/src/brand-loading.tsx) follows the Android adaptive foreground. Its green diamond rises gently during startup and request loading. Use the shared loading component for a localized status and a static mark with Reduce Motion.

## Language and direction

Use [the message catalog](../../apps/mobile/src/messages.ts) for static copy and [the locale provider](../../apps/mobile/src/locale.tsx) for translations, quantities, EGP, dates and status labels. Enter mixed names and prices as named message parameters or isolate them when joining values in a row. Keep email, IDs, codes and password fields independently LTR. Use start/end spacing and mirror only directional controls when the chosen language changes.

The default language follows the first supported device locale, with Arabic as the fallback. My account and the sign-in screen can save a different language. The same selection controls Expo Router and the app's layouts immediately. Navigation rows start on the right in Arabic and the left in English. The language change and sign-in result enter from the reading start with a short fade and slide. With Reduce Motion enabled, the app applies the next view immediately. Verify both languages in a development build for native text entry, system dialogs, and screen-reader order.

## Coverage of the supplied screens

The [screen coverage matrix](mobile-screen-coverage.md) maps all 53 Soft Glass files to native buyer or distributor screens, shared states and development scenarios. The existing API powers buyer and approved distributor workflows. The preview covers capabilities that depend on later backend phases and uses synthetic input and in-memory state. Voice, recommendations and multi-supplier allocation are tracked in the [roadmap](../backend-sprints.md).

## Buyer design system plan

The [mobile UI/UX plan before Live Test](mobile-ui-ux-before-live-test.md) defines the shared component system, the phone comparison layout, and the connected backend work for Egyptian Arabic search and voice.

The Android voice screenshot shows the Home title above the Voice search title, with Back and Cart taking another row. The dedicated voice view should have one screen title, a back control and a single primary action for the current step. The main shopping tabs remain Home, Departments, Cart, Orders and Account. Preserve the MORADK mark, Cairo typography and the existing blue and mint palette. Use the shopping reference for navigation and discovery patterns within MORADK’s own visual identity.

### Shared tokens and components

| Area | Proposed system | First application |
| --- | --- | --- |
| Color and surfaces | Use existing light and dark tokens for text, surface, border, action, focus and state. Use solid surfaces behind forms, prices and long results. Reserve blur for app navigation with the current solid fallback. | Search field, active filters, product cards, recording and error states |
| Type and spacing | Use Cairo regular and bold. Start with caption 13, body 16, section title 20 and screen title 24 logical units. Normalize spacing to 4, 8, 12, 16, 24 and 32. Allow text to wrap and scale. | Screen headers, filter labels, long products and supplier names |
| Shapes and controls | Use shared radii of 12 for fields and compact controls, 16 for buttons and 20–24 for cards. Keep controls at least 48 logical units high. Set clear pressed, focused, busy, disabled and selected states. | Buttons, chips, product cards, quantity selector and recording controls |
| RTL and accessibility | Use start/end alignment, mirror directional icons and isolate mixed-direction Latin names, SKUs and prices. Verify large text, screen-reader order, keyboard avoidance, contrast and Reduce Motion on actual devices. | The same Arabic and English fixtures on Android and iPhone |

Extend [the theme](../../apps/mobile/src/theme.tsx) and [shared controls](../../apps/mobile/src/ui.tsx) when implementing these components. Use the existing [locale provider](../../apps/mobile/src/locale.tsx) and message catalogs for state labels and amount formatting.

### Delivery order

| Increment | Screen layout and tasks | Acceptance |
| --- | --- | --- |
| 1. Navigation and search | Give each screen one compact header. On Home introduce delivery address before search, with voice inside the search entry. On Departments show category tiles, then use the same result list and filters. Keep sort or filter controls beside the result heading. Use recommendation shelves below discovery. | Arabic and English show one title. Search and microphone controls stay visible on a narrow phone. Changing query, filters or delivery address resets the result page. Empty, loading and network failure states offer a way forward. |
| 2. Voice search and product review | Lead with language and configured provider, then record, stop and review editable text. Next show matches with quantity, pack, size and any ambiguity. Keep the testing lab in development builds. Reuse the product card and offer rows for text and voice matches. | Permission denial and provider failure leave typing usable. Quantity changes stay visible before confirmation. The same recording can be compared in the lab on Android and iPhone. No cart write occurs before choosing the offer and confirming the quantity. |
| 3. Cart, comparison and checkout | Put pack count and supplier next to each cart line. Show delivery address, payable total and available strategies with their explanations. Keep comparison secondary to the checkout action. Show an expired quote as a refresh state and disclose supplier replacement at the point of change. | Change one quantity or delivery address and confirm the displayed strategies refresh. Checkout totals agree with the quote. The user can recover from expiry, a delivery conflict or a retry without placing a second order. |

[Buyer request and state mapping](../api/MOBILE_CONTRACT.md#buyer-discovery-requests)

The first increment uses a shared screen header and search bar on Home and Departments. The address opens over the catalog so the query and filters survive a change of delivery address. Results restart from the first page for the new address. Voice and product detail each show their own title and Back control. Device acceptance covers the address overlay, Android system Back, the keyboard and large text in both directions.

The second increment uses one recording action for the selected service. Deepgram starts selected when configured, and Groq remains selectable. An editable transcript follows the recording card. The development lab can send either result into product review while the buyer still confirms the offer and quantity. The cart increment puts the checkout quote action above the optional comparison and hides expired prices after the app returns to the foreground.

### Backend acceptance after design work

The user confirmed the initial voice-search flow on a physical phone. Continue Phase 7 with strategy selection, quote refresh and retry checks on the same buyer fixture. Phase 12 release acceptance still covers consented Egyptian Arabic benchmarks and the remaining physical-device checks. Sprint 5 and Phase 15 cover the deployed Live Test rehearsal and external integrations. Split orders still depend on stock and fulfillment decisions. Learned recommendations still depend on delivered orders. [Remaining backend work](../backend-sprints.md#remaining-backend-work)

## Verification

Check the same fixture in Arabic and English in light and dark mode. Include a long mixed-script supplier name, an address with numerals, a price with piastres, a code input, and a long checkout button label. Test increasing text size, the keyboard, back navigation, and a restart after changing the app language in each direction. Check launcher icon masks and native permission copy in installed Android and iOS builds. Record device, OS, build, locale, and outcome.

On Android and iPhone, check all five tab labels at a large system font size. Confirm that forward and back icons point in the expected direction in both languages. Observe the loading mark during startup and a slow request, toggle Reduce Motion, and background and reopen the app while a request is pending. Enable TalkBack or VoiceOver and confirm that each tab and loading state announces its localized label once. Rebuild an older development client to include `react-native-svg`.
