import { useEffect, useState } from 'react';
import { Animated, AppState, Easing, StyleSheet, Text, useColorScheme, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { useReducedMotion } from './motion';

// Paths follow adaptive-foreground.png and share a viewBox so the diamond can move independently.
const viewBox = '270 270 484 484';

export function BrandLoadingMark({ size = 32, monochrome }: { size?: number; monochrome?: string }) {
  const dark = useColorScheme() === 'dark';
  const reduced = useReducedMotion();
  const [active, setActive] = useState(
    () => AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
  );
  const [lift] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    lift.setValue(0);
    if (reduced || !active) return;
    const options = {
      duration: 620,
      easing: Easing.inOut((value) => Easing.sin(value)),
      isInteraction: false,
      useNativeDriver: true,
    };
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(lift, { ...options, toValue: 1 }),
        Animated.timing(lift, { ...options, toValue: 0 }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, lift, reduced]);

  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox={viewBox}>
        <Defs>
          <LinearGradient id="navy" x1="0%" y1="10%" x2="100%" y2="94%">
            <Stop offset="0" stopColor={dark ? '#B9D2FF' : '#10182B'} />
            <Stop offset="1" stopColor={dark ? '#75A3F1' : '#1C3479'} />
          </LinearGradient>
          <LinearGradient id="green" x1="0%" y1="100%" x2="100%" y2="0%">
            <Stop offset="0" stopColor="#07946D" />
            <Stop offset="1" stopColor="#12B884" />
          </LinearGradient>
        </Defs>
        <Path fill={monochrome ?? 'url(#navy)'} d="M286 722V450C286 395 307 363 341 391L512 527V640L380 533V722Z" />
        <Path fill={monochrome ?? 'url(#green)'} d="M512 527L683 391C717 363 738 395 738 450V722H644V533L512 640Z" />
      </Svg>
      <Animated.View
        style={[StyleSheet.absoluteFill, { transform: [{ translateY: Animated.multiply(lift, -size * 0.055) }] }]}
      >
        <Svg width={size} height={size} viewBox={viewBox}>
          <Path fill={monochrome ?? (dark ? '#35D8A4' : '#12B884')} d="M512 302L602 357L512 412L422 357Z" />
        </Svg>
      </Animated.View>
    </View>
  );
}

export function StartupLoading({ label }: { label: string }) {
  const dark = useColorScheme() === 'dark';
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      style={[layout.screen, { backgroundColor: dark ? '#0A0E14' : '#F2F4F7' }]}
    >
      <BrandLoadingMark size={112} />
      <Text style={{ color: dark ? '#A8B9D0' : '#475569', textAlign: 'center' }}>{label}</Text>
    </View>
  );
}

const layout = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
});
