import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet } from 'react-native';

export function useReducedMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let active = true;
    let updated = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
      updated = true;
      setReduced(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active && !updated) setReduced(value);
      })
      .catch(() => {});
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}

export function MotionScene({
  scene,
  direction,
  reduced,
  fromEnd = false,
  children,
}: {
  scene: string;
  direction: 'rtl' | 'ltr';
  reduced: boolean;
  fromEnd?: boolean;
  children: ReactNode;
}) {
  const [progress] = useState(() => new Animated.Value(1));
  const current = useRef(scene);

  useLayoutEffect(() => {
    const changed = current.current !== scene;
    current.current = scene;
    if (reduced || !changed) {
      progress.setValue(1);
      return;
    }

    progress.setValue(0);
    const enter = Animated.timing(progress, {
      toValue: 1,
      duration: 230,
      easing: Easing.out((value) => Easing.cubic(value)),
      useNativeDriver: true,
      isInteraction: false,
    });
    enter.start();
    return () => enter.stop();
  }, [progress, reduced, scene]);

  return (
    <Animated.View
      style={[
        styles.scene,
        {
          direction,
          opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
          transform: [
            {
              translateX: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [(direction === 'rtl' ? 14 : -14) * (fromEnd ? -1 : 1), 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({ scene: { flex: 1 } });
