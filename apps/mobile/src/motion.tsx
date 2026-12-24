import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';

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

export function MotionCounter({ value, children }: { value: string | number; children: ReactNode }) {
  const reduced = useReducedMotion();
  const [pop] = useState(() => new Animated.Value(1));
  const previous = useRef(value);

  useEffect(() => {
    const changed = previous.current !== value;
    previous.current = value;
    if (reduced || !changed) return;
    pop.setValue(0);
    const anim = Animated.timing(pop, {
      toValue: 1,
      duration: 180,
      easing: Easing.out((v) => Easing.cubic(v)),
      useNativeDriver: true,
      isInteraction: false,
    });
    anim.start();
    return () => anim.stop();
  }, [pop, reduced, value]);

  return (
    <Animated.View
      style={{
        opacity: pop.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }),
        transform: [{ scale: pop.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.92, 1.12, 1] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

const waveSeeds = [0.35, 0.6, 0.9, 0.5, 1, 0.72, 0.42, 0.94, 0.64, 0.88, 0.48, 0.74, 0.36];

export function MotionVoiceWave({
  active,
  activeColor,
  idleColor,
}: {
  active: boolean;
  activeColor: string;
  idleColor: string;
}) {
  const reduced = useReducedMotion();
  const [bars] = useState(() => waveSeeds.map((seed) => new Animated.Value(seed)));

  useEffect(() => {
    if (reduced || !active) {
      bars.forEach((bar, i) => bar.setValue(waveSeeds[i] ?? 0.4));
      return;
    }
    const loops = bars.map((bar, index) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(bar, {
            toValue: 1,
            duration: 320 + (index % 4) * 95,
            easing: Easing.inOut((v) => Easing.sin(v)),
            useNativeDriver: true,
            isInteraction: false,
          }),
          Animated.timing(bar, {
            toValue: 0.24,
            duration: 320 + (index % 3) * 110,
            easing: Easing.inOut((v) => Easing.sin(v)),
            useNativeDriver: true,
            isInteraction: false,
          }),
        ]),
      ),
    );
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
  }, [active, bars, reduced]);

  return (
    <View style={styles.waveRow} accessible={false}>
      {bars.map((bar, index) => (
        <Animated.View
          key={index}
          style={[
            styles.waveBar,
            {
              backgroundColor: active ? activeColor : idleColor,
              transform: [{ scaleY: bar }],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  scene: { flex: 1 },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 46,
  },
  waveBar: {
    width: 4,
    height: 42,
    borderRadius: 999,
  },
});
