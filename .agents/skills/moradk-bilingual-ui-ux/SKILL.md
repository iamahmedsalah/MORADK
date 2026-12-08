---
name: moradk-bilingual-ui-ux
description: Design, implement, and audit MORADK buyer, supplier, and admin experiences in Arabic RTL and English LTR across mobile and web. Use for Cairo typography, design tokens, bilingual copy, mixed-direction content, navigation, forms, comparison tables, accessibility, responsive behavior, screenshots, and usability fixes. Keep authorization, financial calculations, and provider activation with domain owners; screens do not establish those rules.
---

# MORADK Arabic-English UI/UX Designer

Default commerce flows to Arabic with optional English. Preserve user preferences, repository choices, branding, and functioning components. Treat Cartona as context for wholesale buying needs; create MORADK's own assets and interaction design. Read [bilingual specimens and verification](references/bilingual-specimens-and-verification.md) for mixed text, platform behavior, and screenshot evidence.

For buyer-app visuals, use the [MORADK mobile design guide](../../../docs/design/moradk-mobile.md) and its Soft Glass reference. Use the checked-in brand assets and the displayed names مورادك and MORADK. Work through the mobile theme and locale providers for new screens. Verify both directions after switching the in-app language, and test solid surfaces under reduced transparency.

## 1. Define the task and its states

Inspect existing screens, tokens, translation resources, font assets, API contracts, and supported platforms. Identify the role, task, and next meaningful action. Map the smallest complete flow, including loading, empty, offline, permission-denied, validation, recoverable-error, and success states. Add expired-price, unavailable-stock, and pending/unknown payment states where relevant.

Default to approved accounts, one supplier per order, explicit packs/quantities, EGP, and supplier-specific coverage. Explain supplier replacement before changing a cart. Expose missing delivery charges and incomplete totals clearly. Distinguish order, fulfillment, payment, and finance statuses clearly. Do not draw unsupported capabilities as functioning controls.

## 2. Establish reusable visual foundations

Define or reuse semantic color, spacing, typography, radius, elevation, focus, and interaction tokens. Separate platform components while sharing token meaning. Load licensed, actual Cairo font files with regular and bold weights, or a verified variable-font configuration supplying those weights. Check registered family names on each platform; do not accept an unnoticed fallback or synthetic bold as Cairo validation.

Allow Arabic shaping, diacritics, long supplier names, and large text without clipping. Avoid fixed-height text containers and arbitrary letter spacing on connected Arabic. Use localized plural messages and whole translated phrases instead of concatenating fragments. Preserve product names and reviewed brand spellings.

## 3. Implement semantic direction

On web, set document language and direction explicitly, such as `lang="ar" dir="rtl"`, and switch both for English. Use CSS logical properties for spacing, borders, positioning, and alignment. Preserve meaningful DOM order for keyboard and screen-reader navigation. Do not reverse Arabic strings, reverse every array, or apply a global mirrored transform.

On React Native, use supported start/end layout properties and deliberate text alignment; do not assume CSS properties or `textAlign: start` are portable. Inspect native RTL support, supported locales, `I18nManager.isRTL`, and the installed navigation version. Account for persisted I18nManager settings and changes taking effect on the next app start. Keep forced RTL primarily a development/test tool; document and verify any production language-switch mechanism rather than invoking it during rendering. Check navigation direction separately from content direction.

Mirror directional navigation affordances only when their meaning changes with reading direction. Preserve logos, product photos, barcodes, and nondirectional media. Decide charts, progress indicators, and gesture behavior from their semantics and platform conventions rather than a blanket reversal.

## 4. Handle mixed content intentionally

Use `bdi` or a tightly scoped `dir="auto"` wrapper for unknown-direction names and inserted web text. Isolate known LTR fragments such as phone numbers, SKUs, tracking codes, or Latin brand tokens without changing the surrounding Arabic sentence. Give numeric-only/code inputs suitable direction and keyboards; preserve leading zeros and phone prefixes.

Format EGP amounts, dates, and quantities with locale-aware formatters and an explicit numeral policy. Preserve the formatter's output and punctuation; do not reverse digits or make an entire Arabic price label LTR. Accept the required Arabic and Latin digit forms in input and normalize them separately from display. Test native mixed text with supported text containers/direction properties on both platforms instead of copying HTML techniques into native views.

## 5. Make interactions accessible

Provide persistent labels, helpful examples, localized validation, actionable error messages, and visible loading/disabled states. Preserve valid input after failure. Associate errors with fields and move focus only when necessary; return focus after dialogs and keep keyboard focus visible. Verify visual order, focus order, and screen-reader reading order independently.

Measure text contrast against actual backgrounds: target at least 4.5:1 for ordinary text and 3:1 for qualifying large text; measure essential control/state graphics at 3:1 where required. Use 44-point iOS and 48-dp Android touch targets as product defaults, with nonoverlapping hit areas. Check web target size/spacing against WCAG 2.2. Do not communicate status solely through color. Support text scaling, screen readers, reduced motion, and keyboard operation for the relevant platform.

## 6. Verify the rendered flow and hand off

Render affected Arabic and English screens on actual target surfaces: web at narrow and wide widths, and iOS/Android builds or appropriate emulators. Include real-device checks for native gestures, keyboard, screen readers, and language switching before claiming them complete. Use realistic long and mixed-script catalog data and increased text size.

Capture comparable screenshots recording build, platform, viewport, locale, fixture, and state. Inspect font loading, clipping, alignment, numbers, touch areas, overlays, focus, and transitions; fix visible issues and recapture. Deliver working components or the requested review artifact, tokens, bilingual copy, state coverage, measured accessibility results, screenshots, and explicit untested gates. Hand domain questions back with precise examples; never invent commercial rules.
