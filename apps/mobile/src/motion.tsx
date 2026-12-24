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

export function MotionCard({ delay = 0, children }: { delay?: number; children: ReactNode }) {
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(reduced ? 1 : 0));

  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const enter = Animated.timing(progress, {
      toValue: 1,
      duration: 240,
      delay,
      easing: Easing.out((value) => Easing.cubic(value)),
      useNativeDriver: true,
      isInteraction: false,
    });
    enter.start();
    return () => enter.stop();
  }, [delay, progress, reduced]);

  return (
    <Animated.View
      style={{
        opacity: progress,
        transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

export function MotionPop({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(reduced ? 1 : 0.78));
  const [opacity] = useState(() => new Animated.Value(reduced ? 1 : 0));

  useEffect(() => {
    if (reduced) {
      scale.setValue(1);
      opacity.setValue(1);
      return;
    }
    scale.setValue(0.78);
    opacity.setValue(0);
    const anim = Animated.parallel([
      Animated.spring(scale, {
        toValue: 1,
        friction: 7,
        tension: 110,
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
        isInteraction: false,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [opacity, reduced, scale]);

  return <Animated.View style={{ opacity, transform: [{ scale }] }}>{children}</Animated.View>;
}

export function MotionPulse({ active, children }: { active: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  const [pulse] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reduced || !active) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 850,
          easing: Easing.inOut((value) => Easing.sin(value)),
          useNativeDriver: true,
          isInteraction: false,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 850,
          easing: Easing.inOut((value) => Easing.sin(value)),
          useNativeDriver: true,
          isInteraction: false,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse, reduced]);

  return (
    <Animated.View
      style={{
        opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.78] }),
        transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

export function MotionShimmer({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  const [phase] = useState(() => new Animated.Value(0.65));

  useEffect(() => {
    if (reduced) {
      phase.setValue(0.65);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(phase, {
          toValue: 1,
          duration: 720,
          easing: Easing.inOut((value) => Easing.sin(value)),
          useNativeDriver: true,
          isInteraction: false,
        }),
        Animated.timing(phase, {
          toValue: 0.42,
          duration: 720,
          easing: Easing.inOut((value) => Easing.sin(value)),
          useNativeDriver: true,
          isInteraction: false,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [phase, reduced]);

  return <Animated.View style={{ opacity: phase }}>{children}</Animated.View>;
}

const styles = StyleSheet.create({ scene: { flex: 1 } });
