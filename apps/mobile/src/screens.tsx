import type { Order } from '@moradk/api-client';
import { BlurTargetView } from 'expo-blur';
import { createContext, useContext, type ComponentRef, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon, type IconName } from './icons';
import { useLocale } from './locale';
import { MotionCard, MotionPop, MotionScene, useReducedMotion } from './motion';
import { Glass, useTheme } from './theme';
import { Button, Copy, Problem, Skeleton } from './ui';
import { BrandMark, EntryLanguage } from './welcome';

export function Heading({ title, subtitle, section }: { title: string; subtitle?: string; section?: boolean }) {
  const { styles } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <Text accessibilityRole="header" style={section ? styles.sectionHeading : styles.heading}>
        {title}
      </Text>
      {subtitle && <Copy muted>{subtitle}</Copy>}
    </View>
  );
}

export function ScreenHeader({ title, subtitle, onBack }: { title: string; subtitle?: string; onBack?: () => void }) {
  const { t } = useLocale();
  const { styles } = useTheme();
  return (
    <View style={styles.screenHeader}>
      {onBack && <Button label={t('back')} icon="back" iconOnly light onPress={onBack} />}
      <View style={styles.headerTitle}>
        <Heading title={title} subtitle={subtitle} />
      </View>
    </View>
  );
}

const DockInset = createContext(0);
export function ScreenScroll({
  children,
  compact,
  refreshing = false,
  onRefresh,
}: {
  children: ReactNode;
  compact?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const { colors, styles } = useTheme();
  const inset = useContext(DockInset);
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.content, compact && layout.compact, inset > 0 && { paddingBottom: inset + 26 }]}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      refreshControl={
        onRefresh && (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        )
      }
    >
      {children}
    </ScrollView>
  );
}

export function AuthHeader({
  title,
  subtitle,
  onBack,
  busy,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
  busy?: boolean;
}) {
  const { t } = useLocale();
  const { styles } = useTheme();
  return (
    <>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Button icon="back" label={t('back')} light disabled={busy} onPress={onBack} />
        <EntryLanguage disabled={busy} />
      </View>
      <View style={layout.authMark}>
        <BrandMark large />
      </View>
      <Heading title={title} subtitle={subtitle} />
    </>
  );
}

export function TabBar<T extends IconName>({
  children,
  scene,
  shortLabel,
  tabs,
  selected,
  label,
  onSelect,
}: {
  children?: ReactNode;
  scene?: string;
  shortLabel?: (tab: T) => string;
  tabs: readonly T[];
  selected: T;
  label: (tab: T) => string;
  onSelect: (tab: T) => void;
}) {
  const { styles } = useTheme();
  const { direction } = useLocale();
  const insets = useSafeAreaInsets();
  const target = useRef<ComponentRef<typeof BlurTargetView>>(null);
  const reduced = useReducedMotion();
  const bottomOffset = Math.max(insets.bottom, 10);
  const [height, setHeight] = useState(84);
  const dock = (
    <View
      style={[styles.tabBar, { bottom: bottomOffset }]}
      onLayout={(e) => setHeight(Math.ceil(e.nativeEvent.layout.height) + bottomOffset)}
    >
      <Glass dock dockTarget={children ? target : undefined}>
        <View style={styles.tabs} accessibilityRole="tablist">
          {tabs.map((tab) => (
            <Button
              key={tab}
              tab
              light
              icon={tab}
              accessibilityLabel={label(tab)}
              label={shortLabel ? shortLabel(tab) : label(tab)}
              selected={selected === tab}
              onPress={() => onSelect(tab)}
            />
          ))}
        </View>
      </Glass>
    </View>
  );
  if (!children) return dock;
  return (
    <>
      <BlurTargetView ref={target} style={{ flex: 1 }}>
        <DockInset.Provider value={height}>
          <MotionScene scene={scene ?? selected} direction={direction} reduced={reduced}>
            {children}
          </MotionScene>
        </DockInset.Provider>
      </BlurTargetView>
      {dock}
    </>
  );
}

export function StateCard({
  title,
  text,
  icon,
  tone = 'info',
  children,
}: {
  title: string;
  text?: string;
  icon?: IconName;
  tone?: 'info' | 'good' | 'warning' | 'error';
  children?: ReactNode;
}) {
  const { styles, colors } = useTheme();
  const palette =
    tone === 'good'
      ? { fg: colors.good, bg: colors.goodSurface }
      : tone === 'warning'
        ? { fg: colors.warning, bg: colors.warningSurface }
        : tone === 'error'
          ? { fg: colors.error, bg: colors.errorSurface }
          : { fg: colors.primary, bg: colors.selected };
  return (
    <MotionCard>
      <Glass form style={[styles.card, { paddingVertical: 20 }]}>
        {icon && (
          <MotionPop>
            <View style={[styles.statusCircle, { backgroundColor: palette.bg }]}>
              <AppIcon name={icon} color={palette.fg} size={32} />
            </View>
          </MotionPop>
        )}
        <View style={{ gap: 4, alignItems: icon ? 'center' : undefined }}>
          <Text accessibilityRole="header" style={[styles.heading, icon && styles.centerText]}>
            {title}
          </Text>
          {text && <Text style={[styles.text, styles.muted, icon && styles.centerText]}>{text}</Text>}
        </View>
        {children}
      </Glass>
    </MotionCard>
  );
}

export function OrderBadge({ state }: { state: Order['state'] }) {
  const { orderState } = useLocale();
  const { colors, styles } = useTheme();
  const config: { fg: string; bg: string; icon: IconName } =
    state === 'delivered' || state === 'accepted'
      ? { fg: colors.good, bg: colors.goodSurface, icon: 'check' }
      : state === 'placed'
        ? { fg: colors.warning, bg: colors.warningSurface, icon: 'speed' }
        : state === 'rejected' || state === 'cancelled'
          ? { fg: colors.error, bg: colors.errorSurface, icon: 'warning' }
          : { fg: colors.primary, bg: colors.selected, icon: 'delivery' };
  return (
    <View style={[styles.badge, { backgroundColor: config.bg }]}>
      <AppIcon name={config.icon} size={15} color={config.fg} />
      <Text style={[styles.strong, { fontSize: 13, color: config.fg, flexShrink: 1 }]}>{orderState(state)}</Text>
    </View>
  );
}

export function Result({
  result,
  cached,
  children,
}: {
  result: { isPending: boolean; isError: boolean; error: unknown; refetch: () => unknown };
  cached?: boolean;
  children: ReactNode;
}) {
  if (result.isPending) return <Skeleton />;
  return (
    <>
      {result.isError && (
        <Problem
          error={result.error}
          retry={() => {
            void result.refetch();
          }}
        />
      )}
      {(!result.isError || cached) && children}
    </>
  );
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const pending = useRef(false);
  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (error) {
      setError(error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run };
}

export function GlassBottomSheet({
  visible,
  title,
  onClose,
  footer,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const { t, direction } = useLocale();
  const { colors, styles } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={layout.sheetOverlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('back')}
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        <Glass
          elevated
          form
          style={[
            layout.sheetPanel,
            {
              direction,
              paddingBottom: Math.max(insets.bottom, 16),
              borderColor: colors.hairline,
            },
          ]}
        >
          <View style={[layout.sheetHandle, { backgroundColor: colors.border }]} />
          <View style={[styles.spread, { direction, flexWrap: 'nowrap', paddingHorizontal: 16 }]}>
            <Text accessibilityRole="header" numberOfLines={1} style={[styles.sectionHeading, { flex: 1 }]}>
              {title}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('back')}
              onPress={onClose}
              style={[layout.sheetClose, { backgroundColor: colors.selected }]}
            >
              <AppIcon name="cancel" size={16} color={colors.ink} />
            </Pressable>
          </View>
          <ScrollView
            style={layout.sheetScroll}
            contentContainerStyle={[layout.sheetContent, { direction }]}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
          {footer && <View style={layout.sheetFooter}>{footer}</View>}
        </Glass>
      </View>
    </Modal>
  );
}

const layout = StyleSheet.create({
  compact: { width: '100%', maxWidth: 500, alignSelf: 'center', paddingTop: 8, gap: 10 },
  authMark: { alignItems: 'center', paddingTop: 2 },
  sheetOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.36)',
  },
  sheetPanel: {
    maxHeight: '82%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    paddingTop: 10,
    gap: 10,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 999,
    alignSelf: 'center',
  },
  sheetClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetScroll: {
    flexGrow: 0,
  },
  sheetContent: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    gap: 12,
  },
  sheetFooter: {
    paddingHorizontal: 16,
    paddingTop: 6,
  },
});
