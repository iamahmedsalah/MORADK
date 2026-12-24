import { BlurTargetView, BlurView } from 'expo-blur';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import {
  AccessibilityInfo,
  Platform,
  StyleSheet,
  useColorScheme,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useLocale } from './locale';

const light = {
  background: '#F6F7F9',
  surface: '#FFFFFF',
  raised: '#FFFFFF',
  solid: '#FFFFFF',
  ink: '#0F172A',
  muted: '#64748B',
  border: '#E5E7EB',
  primary: '#2563EB',
  onPrimary: '#FFFFFF',
  selected: '#EFF6FF',
  error: '#B91C1C',
  errorSurface: '#FEE2E2',
  good: '#047857',
  goodSurface: '#ECFDF5',
  warning: '#92400E',
  warningSurface: '#FEF3C7',
  blueLayer: '#F1F5F9',
  mintLayer: '#ECFDF5',
};

const dark: typeof light = {
  background: '#0F141B',
  surface: '#171E28',
  raised: '#171E28',
  solid: '#171E28',
  ink: '#F8FAFC',
  muted: '#94A3B8',
  border: '#2A3444',
  primary: '#60A5FA',
  onPrimary: '#0A1524',
  selected: '#1E293B',
  error: '#FCA5A5',
  errorSurface: '#451A1A',
  good: '#6EE7B7',
  goodSurface: '#133829',
  warning: '#FCD34D',
  warningSurface: '#422D12',
  blueLayer: '#1E293B',
  mintLayer: '#133829',
};

function createStyles(colors: typeof light, direction: 'ltr' | 'rtl', solid: boolean) {
  const body = {
    fontFamily: 'Cairo_400Regular',
    color: colors.ink,
    fontSize: 16,
    writingDirection: direction,
    direction,
    // Fabric treats left as paragraph start and right as paragraph end.
    textAlign: 'left',
  } as const;
  return StyleSheet.create({
    screen: { flex: 1, direction, backgroundColor: colors.background },
    header: {
      marginHorizontal: 0,
      marginBottom: 4,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: 0,
      borderBottomWidth: 1,
      borderTopWidth: 0,
      borderLeftWidth: 0,
      borderRightWidth: 0,
    },
    logo: { width: 30, height: 28 },
    scroll: { flex: 1, direction },
    content: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 96, gap: 10, direction },
    tabBar: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      borderRadius: 0,
      borderTopWidth: 1,
      borderLeftWidth: 0,
      borderRightWidth: 0,
      borderBottomWidth: 0,
      boxShadow: solid ? 'none' : '0 -2px 10px rgba(15,23,42,0.06)',
    },
    tabs: { direction, flexDirection: 'row', paddingHorizontal: 6, paddingVertical: 4, gap: 2, alignItems: 'stretch' },
    tabButton: {
      minHeight: 54,
      flexGrow: 1,
      minWidth: 0,
      flexDirection: 'column',
      gap: 2,
      paddingHorizontal: 2,
      paddingVertical: 6,
      borderRadius: 10,
      backgroundColor: 'transparent',
      borderWidth: 0,
    },
    tabText: { fontSize: 11, flexShrink: 0, includeFontPadding: false },
    loadingScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
    centerText: { textAlign: 'center' },
    card: {
      padding: 12,
      gap: 8,
      backgroundColor: colors.solid,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 12,
    },
    badge: {
      direction,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: colors.selected,
      maxWidth: '100%',
      alignSelf: 'flex-start',
    },
    statusCircle: {
      width: 68,
      height: 68,
      borderRadius: 34,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.selected,
      alignSelf: 'center',
    },
    alertBanner: {
      padding: 12,
      gap: 6,
      borderRadius: 10,
      backgroundColor: colors.warningSurface,
    },
    inset: {
      gap: 4,
      padding: 10,
      borderRadius: 10,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
    },
    price: { ...body, fontFamily: 'Cairo_700Bold', fontSize: 22 },
    feature: { direction, padding: 12, gap: 8, borderRadius: 12, backgroundColor: colors.selected },
    symbol: {
      width: 44,
      height: 44,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.selected,
    },
    rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: 4 },
    totalPanel: {
      backgroundColor: colors.goodSurface,
      paddingVertical: 12,
      paddingHorizontal: 16,
      gap: 2,
      borderRadius: 18,
    },
    spread: {
      direction,
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    productGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    productTile: { flexBasis: '46%', flexGrow: 1, minWidth: 150 },
    productArtwork: { minHeight: 80, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    row: { direction, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
    screenHeader: { direction, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
    headerTitle: { flex: 1, minWidth: 0 },
    text: body,
    strong: { ...body, fontFamily: 'Cairo_700Bold' },
    heading: { ...body, fontFamily: 'Cairo_700Bold', fontSize: 21 },
    sectionHeading: { ...body, fontFamily: 'Cairo_700Bold', fontSize: 18 },
    brand: { ...body, fontFamily: 'Cairo_700Bold', fontSize: 18 },
    muted: { color: colors.muted },
    ltr: { direction: 'ltr', writingDirection: 'ltr', textAlign: 'left' },
    input: {
      ...body,
      // Android EditText uses physical gravity for its left and right values.
      textAlign: Platform.OS === 'android' && direction === 'rtl' ? 'right' : 'left',
      backgroundColor: colors.solid,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 10,
      minHeight: 44,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    inputFocused: { borderColor: colors.primary },
    inputWithActions: {
      direction,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.solid,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 10,
      padding: 4,
      gap: 4,
    },
    embeddedInput: { backgroundColor: 'transparent', borderWidth: 0, borderColor: 'transparent' },
    button: {
      minHeight: 44,
      flexDirection: 'row',
      direction,
      gap: 6,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 6,
      borderRadius: 10,
      backgroundColor: colors.primary,
    },
    buttonLight: {
      backgroundColor: colors.solid,
      borderColor: colors.border,
      borderWidth: 1,
    },
    iconButton: { width: 44, paddingHorizontal: 0, borderRadius: 10 },
    buttonSelected: { backgroundColor: colors.selected, borderColor: colors.primary },
    buttonDisabled: { opacity: 0.55 },
    buttonPressed: { opacity: 0.95 },
    buttonText: {
      ...body,
      flexShrink: 1,
      textAlign: 'center',
      fontFamily: 'Cairo_700Bold',
      fontSize: 15,
      color: colors.onPrimary,
    },
    buttonTextDark: { color: colors.ink },
    error: { color: colors.error },
  });
}

type BlurTarget = ComponentRef<typeof BlurTargetView>;

const Theme = createContext<{
  colors: typeof light;
  styles: ReturnType<typeof createStyles>;
  dark: boolean;
  solid: boolean;
  target: React.RefObject<BlurTarget | null>;
} | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { direction } = useLocale();
  const darkMode = useColorScheme() === 'dark';
  const colors = darkMode ? dark : light;
  const target = useRef<BlurTarget>(null);
  const [reducedTransparency, setReducedTransparency] = useState(true);
  useEffect(() => {
    let mounted = true;
    if (Platform.OS === 'ios') {
      void AccessibilityInfo.isReduceTransparencyEnabled()
        .then((reduced) => {
          if (mounted) setReducedTransparency(reduced);
        })
        .catch(() => {});
    }
    const subscription =
      Platform.OS === 'ios'
        ? AccessibilityInfo.addEventListener('reduceTransparencyChanged', setReducedTransparency)
        : undefined;
    return () => {
      mounted = false;
      subscription?.remove();
    };
  }, []);
  const solid =
    Platform.OS === 'ios' ? reducedTransparency : Platform.OS !== 'android' || Number(Platform.Version) < 31;
  const styles = useMemo(() => createStyles(colors, direction, solid), [colors, direction, solid]);
  return <Theme.Provider value={{ colors, styles, dark: darkMode, solid, target }}>{children}</Theme.Provider>;
}

export function useTheme() {
  const theme = useContext(Theme);
  if (!theme) throw new Error('Missing MORADK theme');
  return theme;
}

export function Backdrop() {
  const { target } = useTheme();
  return <BlurTargetView ref={target} pointerEvents="none" style={StyleSheet.absoluteFill} />;
}

export function Glass({
  style,
  children,
  form = false,
  dockTarget,
}: {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  form?: boolean;
  dockTarget?: React.RefObject<BlurTarget | null>;
}) {
  const { colors, dark, solid, target } = useTheme();
  const opaque = solid || (form && dark && Platform.OS === 'android');
  return (
    <View
      style={[
        {
          overflow: 'hidden',
          borderRadius: 22,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: colors.border,
        },
        style,
        {
          backgroundColor: opaque ? colors.solid : 'transparent',
          borderColor: opaque ? colors.border : dark ? 'rgba(196,218,255,0.26)' : 'rgba(255,255,255,0.94)',
          borderWidth: 1,
        },
      ]}
    >
      {!opaque && (
        <BlurView
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          tint={dark ? 'dark' : 'light'}
          intensity={dockTarget ? 78 : 48}
          blurReductionFactor={dockTarget ? 2.5 : 4}
          blurTarget={dockTarget ?? target}
          blurMethod="dimezisBlurViewSdk31Plus"
        />
      )}
      {!opaque && (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: dockTarget ? (dark ? 'rgba(10,21,38,0.68)' : 'rgba(249,252,255,0.59)') : colors.raised,
              borderTopWidth: 1,
              borderTopColor: dark ? 'rgba(255,255,255,0.15)' : 'white',
            },
          ]}
        />
      )}
      {children}
    </View>
  );
}
