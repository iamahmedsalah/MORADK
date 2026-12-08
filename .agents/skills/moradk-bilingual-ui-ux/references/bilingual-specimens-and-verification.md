# Bilingual specimens and verification

## Representative content

Use a realistic specimen set in both locales: an Arabic supplier name, a mixed name such as `شركة النور / Al Noor`, a Latin SKU `OIL-1L-12`, phone `+20 100 123 4567`, a long address, an order ID, and a formatted EGP amount. Include a pack description such as `كرتونة ١٢ زجاجة × ١ لتر`. Check punctuation, parentheses, line wrapping, selection, and copy/paste; correct appearance alone does not establish correct underlying text order.

For a web product card, keep the Arabic sentence in its semantic context and isolate only its dynamic fragments:

```html
<html lang="ar" dir="rtl">
  <p>المورد: <bdi>Al Noor / شركة النور</bdi></p>
  <p>كود المنتج: <bdi dir="ltr">OIL-1L-12</bdi></p>
  <label for="phone">رقم الهاتف</label>
  <input id="phone" type="tel" dir="ltr" autocomplete="tel">
</html>
```

Use escaping or framework text nodes for inserted data; direction wrappers do not sanitize HTML. Apply `dir="auto"` to unknown-direction inputs when their first strong character is an appropriate default. Do not assume it can infer intended direction in every mixed-language sentence. Keep identifiers as strings and preserve leading zeros. Test currency output from the chosen locale formatter instead of constructing Arabic price strings by hand.

## Native direction and fonts

React Native documents that `allowRTL` and `forceRTL` changes persist and take full effect on the next application start. Treat a text-language preference, app-content direction, and navigator direction as related but distinct state. Check the installed Expo/React Native documentation before selecting a restart or runtime-navigation mechanism. Expo behavior and configuration vary by SDK; Expo Go behavior is not sufficient evidence for the shipped app.

Verify Cairo's actual regular and bold assets or variable-font weights. Expo documents that font-family naming can differ between Android and iOS. Inspect rendered glyphs and registered fonts, including Arabic marks, Latin brands, and numerals. Do not claim a web mockup proves native font loading. Obtain licensed assets from the [Cairo font source](https://github.com/google/fonts/tree/main/ofl/cairo).

## Screenshot and interaction protocol

Capture the same fixture and state in Arabic and English. Record platform/device, build, dimensions, font scale, locale, and whether the surface is physical, emulated, or browser-based. Cover the normal view and its most consequential failure state, such as a changed checkout total or permission denial. Include keyboard-open and dialog views when affected. Keep personal/customer data out of shared captures.

Follow screenshots with interaction checks: tab/shift-tab on web, VoiceOver/TalkBack traversal on native, focus entry/return for dialogs, long labels, increased text size, back gestures, and language changes. Verify that a quantity control announces the product and current quantity, and a pending-payment state does not announce payment success. Report measured contrast and hit-area dimensions; avoid asserting general accessibility from a screenshot.

## Official sources

Check current, version-matched documentation before implementation:

- [W3C structural direction](https://www.w3.org/International/questions/qa-html-dir.en) and [inline bidirectional markup](https://www.w3.org/International/articles/inline-bidi-markup/index) explain semantic direction and isolation.
- [React Native I18nManager](https://reactnative.dev/docs/i18nmanager), [Expo localization](https://docs.expo.dev/guides/localization/), and [Expo Font](https://docs.expo.dev/versions/latest/sdk/font/) cover native behavior.
- [WCAG text contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html), and [target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) define checks and exceptions.
- [Apple button guidance](https://developer.apple.com/design/human-interface-guidelines/buttons) and [Android touch targets](https://support.google.com/accessibility/android/answer/7101858) support platform-specific target measurements.
