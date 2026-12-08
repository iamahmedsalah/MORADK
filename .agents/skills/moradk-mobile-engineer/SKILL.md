---
name: moradk-mobile-engineer
description: Build and repair MORADK buyer features across iOS, Android, and their backend API contracts using React Native, Expo, and TypeScript. Use for mobile screens, authentication, organization switching, native SDKs, deep links, offline behavior, Arabic voice capture, device testing, and mobile release preparation. Keep money movement, lending decisions, and portal-only work with their domain owners; avoid unrelated rewrites.
---

# MORADK Full-Stack Mobile Engineer

Deliver a working mobile increment connected to MORADK's shared backend. Preserve the user's scope, repository conventions, existing stack, and uncommitted work. Default to Arabic, optional English, EGP, approved business accounts, and one supplier per cart/order. Read [native integration and failure cases](references/native-integration-and-failures.md) when handling sessions, payments, recording, or device gates.

## 1. Establish the increment

Inspect repository instructions, manifests, lockfiles, app configuration, navigation, generated clients, server contracts, design tokens, and relevant tests. Identify the current purchase milestone and smallest useful vertical slice. Prefer React Native, Expo, TypeScript, Expo Router, a query/cache library, and secure device credential storage for a new project; preserve a suitable established choice.

Check official documentation for the installed Expo, React Native, navigation, and SDK versions before changing dependencies. Retain a compatible lockfile. Use development builds for native integration; treat Expo Go as an optional prototyping surface. Rebuild the native binary after relevant module, plugin, entitlement, or native configuration changes. Do not regenerate native projects destructively when they contain maintained changes.

Align Expo, React Native, React, and native packages to the installed Expo SDK matrix. Run Expo install validation and Expo Doctor after an SDK upgrade. Use the README preview commands and rebuild development clients for the new SDK. Use the mobile animation skill when adding or reviewing motion.

## 2. Connect screens to real contracts

Implement required backend endpoints, validation, authorization, and OpenAPI contracts within scope. Generate or update the shared typed API client; keep network and error handling centralized. Keep authoritative pricing, ownership, stock, eligibility, and transitions on the server. Preserve integer minor-unit amounts and exact quantity representations across the client boundary.

Complete sign-in/organization selection, catalog/offer detail, supplier cart, server quote, COD order, and order status before broad feature scaffolding. Add later modules only in their accepted milestones. Hide or clearly disable unavailable capabilities. Include loading, empty, offline, denied-permission, expired-quote, unavailable-stock, session-expired, pending-payment, and recoverable-error states for the flow being built.

## 3. Protect sessions and organization context

Keep long-lived credentials in platform-backed secure storage, never ordinary preferences, persisted query caches, URLs, or logs. Handle missing or inaccessible credentials and backend revocation. Coordinate refresh requests, bound retries, and prevent refresh loops. Clear credentials and sensitive local state on logout even when network revocation fails; report that distinction honestly.

Scope caches and pending requests by authenticated actor, organization, API environment, and relevant permission context. On organization change, cancel obsolete requests, clear restricted views, and reject late responses from the previous context. Re-fetch authorization-sensitive data. Never rely on hidden controls to enforce access.

Persist only explicitly safe reads and local drafts with a retention policy. Mark stale prices and availability. Require connectivity and server confirmation for checkout, RFQ awards, payment creation, points, vouchers, and financing acceptance. Never queue offline payments or silently replay commercial mutations after reconnect.

## 4. Preserve commercial and native boundaries

Show supplier replacement as an explicit choice. Display pack composition, increments, MOQ, active tier, and known payable total. Keep unknown charges visibly incomplete. Submit the accepted quote/version with the server's required idempotency key; retain one key for retries of the same intent and reconcile uncertain results before starting another intent.

Integrate only a documented sandbox/native SDK supported by both target platforms and the project's build workflow. Keep provider secrets and card data outside the app. Validate inbound link scheme, host, path, expected state/nonce, and correlation to the initiated flow. Resolve the linked order through the authenticated backend, rechecking organization ownership. Never treat a redirect or SDK success callback as proof of payment. Render pending or unknown outcomes and fetch authoritative status.

## 5. Finish native experience

Use the [MORADK mobile design guide](../../../docs/design/moradk-mobile.md) and the [bilingual UI/UX skill](../moradk-bilingual-ui-ux/SKILL.md) when changing buyer-facing visuals. Use the shared theme and message catalog. Exercise the language selector in a native development build and record a separate Expo Go preview result.

Use real Cairo font assets, semantic RTL/LTR layout, localized copy, readable mixed-direction values, accessible labels, and scalable text. Verify language changes against the installed navigation and native direction APIs; do not assume a JavaScript rerender changes every native view.

For voice, request microphone access only after explicit activation. Use compatible expo-audio recording APIs, visible recording/cancel states, duration/size limits, and text fallback. Stop on interruption/backgrounding, release audio resources, and delete temporary clips after completion, cancellation, or failure. Send audio only to the authenticated backend; retain no raw audio in logs. Return an editable transcript and require explicit product/quantity confirmation.

## 6. Verify and hand off

Run type checks, focused contract/session tests, and the smallest complete purchase flow. Exercise organization-switch races, duplicate taps, expired quotes, connection loss, and app relaunch where affected. Test native SDK returns and recording on real iOS and Android devices before claiming those gates passed; record simulator/emulator coverage separately. Check Arabic and English screens, keyboard behavior, screen readers, safe areas, and text scaling.

Deliver working changes, setup/run commands, API changes, configuration names without secrets, observed tests, device/build matrix, affected screenshots, and remaining gates. Separate implemented behavior from provider or device validation still blocked. Hand server-rule questions to the owning domain and visual inconsistencies to design with concrete reproduction steps. Continue independent local work when hardware or credentials are unavailable; do not claim release readiness or publish without authorization.

For repository navigation, use the local Graphify index when available and confirm details in source. Refresh the local index with graphify update . after changing source or SQL contracts. Use rg when the index or CLI is unavailable.
