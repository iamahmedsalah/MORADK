---
name: moradk-mobile-animation
description: Design, implement, and verify motion in the MORADK Expo buyer app. Use for navigation transitions, loading and success motion, gestures, scrolling effects, reduced motion, and Arabic RTL or English LTR behavior on Android and iOS.
---

# MORADK mobile animation

Use the [MORADK mobile design guide](../../../docs/design/moradk-mobile.md) for Soft Glass surfaces and logo placement. Keep the logo orientation stable under language changes and verify optional motion with reduced transparency and reduced motion enabled.

- Define the state change the animation should communicate. Use native Expo Router transitions for navigation and React Native Animated for simple opacity or transform feedback. Choose Reanimated and Worklets when an interaction needs UI-thread gestures or coordinated layout. If needed, install the pair selected by the current Expo SDK and rebuild the development client.
- Read the device's Reduce Motion preference before starting optional motion. Subscribe to changes and remove the subscription on unmount. Under reduced motion, show the final state immediately and keep the same focus, status announcement, and controls.
- Use logical start and end for direction-sensitive motion. Check Arabic RTL and English LTR on the relevant native surface. Keep numeric and mixed-direction text legible during the transition.
- Make repeated taps, gesture cancellation, unmount, and backgrounding converge on the current state. Keep API outcomes authoritative. Checkout feedback and interaction availability depend on the actual order result.
- Prefer opacity and transforms for simple effects. Check interrupted transitions, larger text, and screen-reader focus in a development build. Record the platform, locale, motion setting, and target actually exercised. A bundle export verifies bundling.

Use the documentation for the installed versions before changing native dependencies or animation APIs. [React Native Animated](https://reactnative.dev/docs/animated) · [AccessibilityInfo](https://reactnative.dev/docs/accessibilityinfo) · [Reanimated accessibility](https://docs.swmansion.com/react-native-reanimated/docs/guides/accessibility/)
