import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from './icons';
import { useTheme } from './theme';

export function LanguageTransition({
  language,
  direction,
  reduced,
  children,
}: {
  language: 'ar' | 'en';
  direction: 'rtl' | 'ltr';
  reduced: boolean;
  children: ReactNode;
}) {
  const { colors, styles: themeStyles } = useTheme();
  const [contentProgress] = useState(() => new Animated.Value(1));
  const [pillProgress] = useState(() => new Animated.Value(0));
  const [showPill, setShowPill] = useState(false);
  const previous = useRef(language);

  useLayoutEffect(() => {
    const changed = previous.current !== language;
    previous.current = language;
    if (reduced || !changed) {
      contentProgress.setValue(1);
      pillProgress.setValue(0);
      setShowPill(false);
      return;
    }

    contentProgress.setValue(0);
    pillProgress.setValue(0);
    setShowPill(true);

    const contentAnim = Animated.timing(contentProgress, {
      toValue: 1,
      duration: 320,
      easing: Easing.out((value) => Easing.cubic(value)),
      useNativeDriver: true,
      isInteraction: false,
    });

    const pillAnim = Animated.sequence([
      Animated.spring(pillProgress, {
        toValue: 1,
        friction: 8,
        tension: 120,
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.delay(580),
      Animated.timing(pillProgress, {
        toValue: 0,
        duration: 240,
        easing: Easing.in((value) => Easing.cubic(value)),
        useNativeDriver: true,
        isInteraction: false,
      }),
    ]);

    const combined = Animated.parallel([contentAnim, pillAnim]);
    combined.start(({ finished }) => {
      if (finished) setShowPill(false);
    });
    return () => combined.stop();
  }, [contentProgress, language, pillProgress, reduced]);

  const offset = direction === 'rtl' ? 28 : -28;
  const label = language === 'ar' ? 'العربية' : 'English';

  return (
    <View style={styles.scene}>
      <Animated.View
        style={[
          styles.scene,
          {
            direction,
            opacity: contentProgress.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] }),
            transform: [
              { translateX: contentProgress.interpolate({ inputRange: [0, 1], outputRange: [offset, 0] }) },
              { scale: contentProgress.interpolate({ inputRange: [0, 1], outputRange: [0.985, 1] }) },
            ],
          },
        ]}
      >
        {children}
      </Animated.View>
      {showPill && (
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.languagePillWrap,
            {
              opacity: pillProgress,
              transform: [
                { translateY: pillProgress.interpolate({ inputRange: [0, 1], outputRange: [-18, 0] }) },
                { scale: pillProgress.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
              ],
            },
          ]}
        >
          <View
            style={[
              styles.languagePill,
              {
                backgroundColor: colors.solid,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={[styles.languagePillDot, { backgroundColor: colors.selected }]}>
              <AppIcon name="language" size={16} color={colors.primary} />
            </View>
            <Text style={[themeStyles.strong, { color: colors.ink, fontSize: 15 }]}>{label}</Text>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  scene: { flex: 1 },
  languagePillWrap: {
    position: 'absolute',
    top: 14,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  languagePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    shadowColor: '#0F172A',
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  languagePillDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
