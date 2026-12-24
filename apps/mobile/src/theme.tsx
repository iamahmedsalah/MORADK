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
  background: '#F2F4F7',
  surface: 'rgba(255, 255, 255, 0.72)',
  elevated: 'rgba(255, 255, 255, 0.88)',
  raised: 'rgba(255, 255, 255, 0.72)',
  dock: 'rgba(255, 255, 255, 0.70)',
  dockActive: 'rgba(255, 255, 255, 0.95)',
  dockBorder: 'rgba(255, 255, 255, 0.78)',
  hairline: 'rgba(15, 23, 42, 0.08)',
  solid: '#FFFFFF',
  ink: '#0F172A',
  muted: '#475569',
  border: '#D0D8E4',
  primary: '#2563EB',
  onPrimary: '#FFFFFF',
  selected: '#DBEAFE',
  error: '#A32323',
  errorSurface: '#FEE2E2',
  good: '#176346',
  goodSurface: '#D9F2E8',
  warning: '#774409',
  warningSurface: '#FFF0C9',
  blueLayer: '#D9E9FC',
  mintLayer: '#D9F2E8',
};

const dark: typeof light = {
  background: '#0A0E14',
  surface: 'rgba(17, 24, 39, 0.64)',
  elevated: 'rgba(20, 29, 44, 0.86)',
  raised: 'rgba(17, 24, 39, 0.68)',
  dock: 'rgba(17, 24, 39, 0.68)',
  dockActive: 'rgba(255, 255, 255, 0.12)',
  dockBorder: 'rgba(255, 255, 255, 0.14)',
  hairline: 'rgba(255, 255, 255, 0.09)',
  solid: '#141D2C',
  ink: '#F8FAFC',
  muted: '#A8B9D0',
  border: '#40506A',
  primary: '#60A5FA',
  onPrimary: '#0A1524',
  selected: '#233C60',
  error: '#FDA4A4',
  errorSurface: '#451A1A',
  good: '#A1E8CE',
  goodSurface: '#174234',
  warning: '#FFDB94',
  warningSurface: '#493619',
  blueLayer: '#172940',
  mintLayer: '#164037',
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
    header: { marginHorizontal: 16, marginBottom: 10, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 22 },
    logo: { width: 40, height: 34 },
    scroll: { flex: 1, direction },
    content: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 32, gap: 12, direction },
    tabBar: {
      position: 'absolute',
      left: 14,
      right: 14,
      bottom: 12,
      borderRadius: 999,
      shadowColor: '#0F172A',
      shadowOpacity: 0.12,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 10 },
      elevation: 6,
    },
    tabs: {
      direction,
      flexDirection: 'row',
      gap: 2,
      padding: 5,
    },
    tabButton: {
      flex: 1,
      minWidth: 0,
      minHeight: 52,
      flexDirection: 'column',
      gap: 2,
      paddingHorizontal: 4,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: 'transparent',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'transparent',
    },
    tabText: { fontSize: 11 },
    loadingScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
    centerText: { textAlign: 'center' },
    card: {
      padding: 14,
      gap: 10,
      overflow: 'hidden',
      backgroundColor: solid ? colors.solid : colors.surface,
      borderColor: solid ? colors.border : colors.hairline,
      borderWidth: 1,
      borderRadius: 22,
      ...(Platform.OS === 'ios'
        ? {
            shadowColor: '#0F172A',
            shadowOpacity: 0.05,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 4 },
          }
        : {
            // Android hardware elevation on semi-transparent rgba views draws an inner white shadow plate.
            elevation: solid ? 2 : 0,
          }),
    },
    badge: {
      direction,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: colors.selected,
      maxWidth: '100%',
      alignSelf: 'flex-start',
    },
    statusCircle: {
      width: 76,
      height: 76,
      borderRadius: 38,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.selected,
      alignSelf: 'center',
    },
    alertBanner: {
      padding: 14,
      gap: 6,
      borderRadius: 16,
      backgroundColor: colors.warningSurface,
    },
    inset: {
      gap: 6,
      padding: 12,
      borderRadius: 16,
      backgroundColor: solid ? colors.solid : colors.elevated,
      borderWidth: 1,
      borderColor: solid ? colors.border : colors.hairline,
    },
    price: { ...body, fontFamily: 'Cairo_700Bold', fontSize: 26 },
    feature: { direction, padding: 16, gap: 12, borderRadius: 24, backgroundColor: colors.selected },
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
    heading: { ...body, fontFamily: 'Cairo_700Bold', fontSize: 24 },
    sectionHeading: { ...body, fontFamily: 'Cairo_700Bold', fontSize: 20 },
    brand: { ...body, fontFamily: 'Cairo_700Bold', fontSize: 20 },
    muted: { color: colors.muted },
    ltr: { direction: 'ltr', writingDirection: 'ltr', textAlign: 'left' },
    input: {
      ...body,
      // Android EditText uses physical gravity for its left and right values.
      textAlign: Platform.OS === 'android' && direction === 'rtl' ? 'right' : 'left',
      backgroundColor: solid ? colors.solid : colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 14,
      minHeight: 48,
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
      borderRadius: 16,
      padding: 4,
      gap: 4,
    },
    embeddedInput: { backgroundColor: 'transparent', borderWidth: 0, borderColor: 'transparent' },
    button: {
      minHeight: 48,
      flexDirection: 'row',
      direction,
      gap: 8,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 16,
      backgroundColor: colors.primary,
    },
    buttonLight: {
      backgroundColor: solid ? colors.solid : colors.surface,
      borderColor: colors.border,
      borderWidth: StyleSheet.hairlineWidth,
    },
    iconButton: { width: 48, paddingHorizontal: 0, borderRadius: 12 },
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
  const { colors, target } = useTheme();
  return (
    <BlurTargetView ref={target} pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View
        style={{
          position: 'absolute',
          top: -85,
          right: -72,
          width: 320,
          height: 320,
          borderRadius: 160,
          backgroundColor: colors.blueLayer,
        }}
      />
      <View
        style={{
          position: 'absolute',
          bottom: -100,
          left: -125,
          width: 350,
          height: 350,
          borderRadius: 175,
          backgroundColor: colors.mintLayer,
        }}
      />
    </BlurTargetView>
  );
}

export function Glass({
  style,
  children,
  form = false,
  elevated = false,
  dock = false,
  dockTarget,
}: {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  form?: boolean;
  elevated?: boolean;
  dock?: boolean;
  dockTarget?: React.RefObject<BlurTarget | null>;
}) {
  const { colors, dark, solid, target } = useTheme();
  const opaque = solid || (form && dark && Platform.OS === 'android');
  const backgroundColor = opaque ? colors.solid : dock ? colors.dock : elevated ? colors.elevated : colors.raised;
  const borderColor = opaque ? colors.border : dock ? colors.dockBorder : colors.hairline;
  const intensity = dock ? 44 : elevated ? 36 : 28;
  return (
    <View
      style={[
        {
          overflow: 'hidden',
          borderRadius: dock ? 999 : 22,
          borderWidth: 1,
          borderColor,
          backgroundColor,
        },
        style,
      ]}
    >
      {!opaque && (
        <BlurView
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          tint={dark ? 'dark' : 'light'}
          intensity={intensity}
          blurTarget={dockTarget ?? target}
          blurMethod="dimezisBlurViewSdk31Plus"
        />
      )}
      {children}
    </View>
  );
}
