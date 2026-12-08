# MORADK mobile design

Use the [Soft Glass reference](soft-glass.md) with the choices implemented in the mobile theme and locale providers. The brand sources are the [supplied SVG](source/MORADK.svg) and [supplied image](source/MORADK-%20indde%20icon.jpg). The app sources its launcher icon and Android adaptive layers from `apps/mobile/assets/brand/`. The in-app header pairs the box mark with the live label **مورادك** or **MORADK**. Keep the mark's orientation in either language.

## Surfaces and interaction

Use the light and dark semantic tokens in [the theme](../../apps/mobile/src/theme.tsx). Raised navigation uses blur on iOS and Android 12 or later. Cards use tinted surfaces. Use the solid palette when iOS Reduce Transparency is enabled or when Android blur is unavailable. Keep normal text readable against the tinted background. Use the Cairo assets already registered by the buyer screen. Allow labels to wrap and make primary controls at least 48 logical units high.

Use named [Lucide icons](../../apps/mobile/src/icons.tsx) in the tab bar and for recognizable actions. Keep visible labels for navigation, account, and checkout actions. Hide decorative icons from assistive technology when the parent already announces the label. Mirror back and forward controls in RTL and preserve the MORADK mark's orientation. The [SVG loading mark](../../apps/mobile/src/brand-loading.tsx) follows the Android adaptive foreground. Its green diamond rises gently during startup and request loading. Use the shared loading component for a localized status and a static mark with Reduce Motion.

## Language and direction

Use [the message catalog](../../apps/mobile/src/messages.ts) for static copy and [the locale provider](../../apps/mobile/src/locale.tsx) for translations, quantities, EGP, dates and status labels. Enter mixed names and prices as named message parameters or isolate them when joining values in a row. Keep email, IDs, codes and password fields independently LTR. Use start/end spacing and mirror only directional controls when the chosen language changes.

The default language follows the first supported device locale, with Arabic as the fallback. My account and the sign-in screen can save a different language. The same selection controls Expo Router and the app's layouts immediately. Navigation rows start on the right in Arabic and the left in English. The language change and sign-in result enter from the reading start with a short fade and slide. With Reduce Motion enabled, the app applies the next view immediately. Verify both languages in a development build for native text entry, system dialogs, and screen-reader order.

## Coverage of the supplied screens

The [screen coverage matrix](mobile-screen-coverage.md) maps all 53 Soft Glass files to native buyer or distributor screens, shared states and development scenarios. The existing API powers buyer and approved distributor workflows. The preview covers capabilities that depend on later backend phases and uses synthetic input and in-memory state. Voice, recommendations and multi-supplier allocation are tracked in the [roadmap](../backend-sprints.md).

## Verification

Check the same fixture in Arabic and English in light and dark mode. Include a long mixed-script supplier name, an address with numerals, a price with piastres, a code input, and a long checkout button label. Test increasing text size, the keyboard, back navigation, and a restart after changing the app language in each direction. Check launcher icon masks and native permission copy in installed Android and iOS builds. Record device, OS, build, locale, and outcome.

On Android and iPhone, check all four tab labels at a large system font size. Confirm that forward and back icons point in the expected direction in both languages. Observe the loading mark during startup and a slow request, toggle Reduce Motion, and background and reopen the app while a request is pending. Enable TalkBack or VoiceOver and confirm that each tab and loading state announces its localized label once. Rebuild an older development client to include `react-native-svg`.
