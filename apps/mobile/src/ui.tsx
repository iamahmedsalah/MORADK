import { useRef, useState, type ComponentRef, type Ref, type ReactNode } from 'react';
import { Animated, Pressable, Text, TextInput, View, type TextInputProps } from 'react-native';

import { BrandLoadingMark } from './brand-loading';
import { AppIcon, type IconName } from './icons';
import { useLocale, type Language } from './locale';
import { MotionShimmer, useReducedMotion } from './motion';
import { useTheme } from './theme';

export function Copy({
  children,
  ltr,
  muted = false,
  strong = false,
}: {
  children: ReactNode;
  ltr?: boolean;
  muted?: boolean;
  strong?: boolean;
}) {
  const { styles } = useTheme();
  return (
    <Text style={[strong ? styles.strong : styles.text, ltr && styles.ltr, muted && styles.muted]}>{children}</Text>
  );
}

export function InfoBadge({
  icon,
  label,
  warning = false,
  tone,
}: {
  icon: IconName;
  label: string;
  warning?: boolean;
  tone?: 'info' | 'good' | 'warning' | 'error';
}) {
  const { styles, colors } = useTheme();
  const resolved = tone ?? (warning ? 'warning' : 'info');
  const palette =
    resolved === 'good'
      ? { fg: colors.good, bg: colors.goodSurface }
      : resolved === 'warning'
        ? { fg: colors.warning, bg: colors.warningSurface }
        : resolved === 'error'
          ? { fg: colors.error, bg: colors.errorSurface }
          : { fg: colors.primary, bg: colors.selected };
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]}>
      <AppIcon name={icon} size={15} color={palette.fg} />
      <Text style={[styles.strong, { flexShrink: 1, fontSize: 13, color: palette.fg }]}>{label}</Text>
    </View>
  );
}

export function Field({
  label,
  ltr,
  trailing,
  embeddedActions = false,
  onFocus,
  onBlur,
  ...props
}: TextInputProps & {
  label: string;
  ltr?: boolean;
  trailing?: ReactNode;
  embeddedActions?: boolean;
}) {
  const { styles, colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const input = (
    <TextInput
      {...props}
      accessibilityLabel={label}
      placeholderTextColor={colors.muted}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      style={[
        styles.input,
        ltr && styles.ltr,
        focused && styles.inputFocused,
        trailing ? { flex: 1, minWidth: 0 } : undefined,
        embeddedActions && styles.embeddedInput,
        props.style,
      ]}
    />
  );
  return (
    <View style={{ gap: 4 }}>
      <Copy strong>{label}</Copy>
      {trailing ? (
        <View
          style={
            embeddedActions
              ? [styles.inputWithActions, focused && styles.inputFocused]
              : [styles.row, { flexWrap: 'nowrap' }]
          }
        >
          {input}
          {trailing}
        </View>
      ) : (
        input
      )}
    </View>
  );
}

export function PasswordField(props: Omit<TextInputProps, 'secureTextEntry'>) {
  const { t } = useLocale();
  const { styles, colors } = useTheme();
  const [visible, setVisible] = useState(false);
  return (
    <Field
      {...props}
      label={t('password')}
      ltr
      secureTextEntry={!visible}
      trailing={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(visible ? 'hidePassword' : 'showPassword')}
          accessibilityState={{ disabled: props.editable === false }}
          disabled={props.editable === false}
          onPress={() => setVisible(!visible)}
          style={[
            styles.buttonLight,
            { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
          ]}
        >
          <AppIcon name={visible ? 'hide' : 'show'} color={colors.primary} />
        </Pressable>
      }
    />
  );
}

export function TextAction({
  label,
  icon,
  onPress,
  disabled,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { styles, colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.row,
        { minHeight: 48, alignSelf: 'flex-start', paddingHorizontal: 4 },
        disabled && styles.buttonDisabled,
      ]}
    >
      {icon && <AppIcon name={icon} size={17} color={colors.primary} />}
      <Text style={[styles.strong, { color: colors.primary, flexShrink: 1 }]}>{label}</Text>
    </Pressable>
  );
}

export function Button({
  buttonRef,
  label,
  accessibilityLabel,
  onPress,
  disabled,
  light,
  ltr,
  selected,
  expanded,
  icon,
  iconOnly,
  busy,
  tab,
}: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  disabled?: boolean;
  light?: boolean;
  ltr?: boolean;
  selected?: boolean;
  expanded?: boolean;
  icon?: IconName;
  iconOnly?: boolean;
  busy?: boolean;
  tab?: boolean;
  buttonRef?: Ref<ComponentRef<typeof View>>;
}) {
  const { styles, colors } = useTheme();
  const reduced = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const unavailable = disabled || busy;

  function pressTo(toValue: number) {
    if (reduced || unavailable) return;
    Animated.spring(scale, {
      toValue,
      friction: 8,
      tension: 180,
      useNativeDriver: true,
      isInteraction: false,
    }).start();
  }

  return (
    <Animated.View style={[tab && { flexGrow: 1, flexBasis: 0, minWidth: 0 }, { transform: [{ scale }] }]}>
      <Pressable
        ref={buttonRef}
        accessibilityRole={tab ? 'tab' : 'button'}
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: unavailable, selected, busy, expanded }}
        disabled={unavailable}
        onPressIn={() => pressTo(0.97)}
        onPressOut={() => pressTo(1)}
        onPress={onPress}
        style={({ pressed }) => [
          styles.button,
          light && !tab && styles.buttonLight,
          tab && styles.tabButton,
          iconOnly && styles.iconButton,
          selected && (tab ? { backgroundColor: colors.selected } : styles.buttonSelected),
          pressed && styles.buttonPressed,
          disabled && !busy && styles.buttonDisabled,
        ]}
      >
        {busy ? (
          <BrandLoadingMark size={20} monochrome={light || selected ? colors.ink : colors.onPrimary} />
        ) : icon ? (
          <AppIcon
            name={icon}
            size={tab ? 22 : iconOnly ? 20 : 18}
            color={tab ? (selected ? colors.primary : colors.muted) : light || selected ? colors.ink : colors.onPrimary}
          />
        ) : null}
        {!iconOnly && (
          <Text
            maxFontSizeMultiplier={tab ? 1.35 : undefined}
            style={[
              styles.buttonText,
              ltr && { writingDirection: 'ltr' },
              (light || selected) && styles.buttonTextDark,
              tab && styles.tabText,
              tab && { color: selected ? colors.primary : colors.muted },
            ]}
          >
            {label}
          </Text>
        )}
      </Pressable>
    </Animated.View>
  );
}

export function Loading({ label, centered = false }: { label?: string; centered?: boolean }) {
  const { styles } = useTheme();
  const { t } = useLocale();
  const message = label ?? t('loading');
  return (
    <View
      style={centered ? styles.loadingScreen : styles.row}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={message}
      accessibilityLiveRegion="polite"
    >
      <BrandLoadingMark size={centered ? 112 : 32} />
      <Text style={[styles.text, styles.muted, centered && styles.centerText]}>{message}</Text>
    </View>
  );
}

export function Skeleton({ count = 3 }: { count?: number }) {
  const { t, direction } = useLocale();
  const { colors, styles } = useTheme();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t('loading')} style={{ gap: 10 }}>
      {Array.from({ length: count }).map((_, cardIndex) => (
        <MotionShimmer key={cardIndex}>
          <View style={styles.card}>
            <View style={{ direction, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 56, height: 56, borderRadius: 14, backgroundColor: colors.blueLayer }} />
              <View style={{ flex: 1, gap: 8 }}>
                <View style={{ height: 14, borderRadius: 6, width: '74%', backgroundColor: colors.border }} />
                <View style={{ height: 11, borderRadius: 6, width: '52%', backgroundColor: colors.border }} />
                <View style={{ height: 10, borderRadius: 6, width: '36%', backgroundColor: colors.selected }} />
              </View>
            </View>
            <View style={{ direction, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ height: 18, borderRadius: 6, width: 84, backgroundColor: colors.border }} />
              <View style={{ height: 34, borderRadius: 12, width: 96, backgroundColor: colors.selected }} />
            </View>
          </View>
        </MotionShimmer>
      ))}
    </View>
  );
}

export function Problem({ error, retry }: { error: unknown; retry?: () => void }) {
  const { styles, colors } = useTheme();
  const { problem, t } = useLocale();
  const isNetwork = error instanceof Error && (error.name === 'AbortError' || error instanceof TypeError);
  return (
    <View style={[styles.card, { alignItems: 'center', paddingVertical: 20 }]}>
      <View style={[styles.statusCircle, { backgroundColor: isNetwork ? colors.warningSurface : colors.errorSurface }]}>
        <AppIcon name="warning" size={32} color={isNetwork ? colors.warning : colors.error} />
      </View>
      <Text
        accessibilityRole="alert"
        style={[styles.strong, styles.centerText, { color: isNetwork ? colors.warning : colors.error }]}
      >
        {isNetwork ? t('networkUnavailable') : problem(error)}
      </Text>
      {isNetwork && <Text style={[styles.text, styles.muted, styles.centerText]}>{t('networkRetry')}</Text>}
      {retry && (
        <View style={{ width: '100%' }}>
          <Button label={t('retry')} icon="refresh" onPress={retry} />
        </View>
      )}
    </View>
  );
}

export function LanguageSettings() {
  const { t, language, changeLanguage } = useLocale();
  const { styles, colors } = useTheme();
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function select(next: Language) {
    if (saving.current || next === language) return;
    saving.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await changeLanguage(next);
    } catch {
      setFailed(true);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <AppIcon name="language" color={colors.muted} />
        <Copy strong>{t('language')}</Copy>
      </View>
      <View style={styles.row}>
        <Button label="العربية" light selected={language === 'ar'} disabled={busy} onPress={() => void select('ar')} />
        <Button
          label="English"
          light
          ltr
          selected={language === 'en'}
          disabled={busy}
          onPress={() => void select('en')}
        />
      </View>
      {failed && (
        <Text accessibilityRole="alert" style={[styles.text, styles.error]}>
          {t('languageFailed')}
        </Text>
      )}
    </View>
  );
}

export function ListRow({
  icon,
  label,
  value,
  danger = false,
  onPress,
}: {
  icon: IconName;
  label: string;
  value?: string;
  danger?: boolean;
  onPress: () => void;
}) {
  const { direction } = useLocale();
  const { colors, styles } = useTheme();
  const tint = danger ? colors.error : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${label} · ${value}` : label}
      onPress={onPress}
      style={({ pressed }) => [
        {
          direction,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          minHeight: 50,
          paddingVertical: 10,
          paddingHorizontal: 12,
          gap: 10,
        },
        pressed && { backgroundColor: colors.background },
      ]}
    >
      <View style={{ direction, flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
        <View
          style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: danger ? colors.errorSurface : colors.background,
          }}
        >
          <AppIcon name={icon} size={17} color={tint} />
        </View>
        <Text numberOfLines={1} style={[styles.strong, { fontSize: 15, color: tint, flexShrink: 1 }]}>
          {label}
        </Text>
      </View>
      <View style={{ direction, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {value ? (
          <Text numberOfLines={1} style={[styles.text, styles.muted, { fontSize: 13 }]}>
            {value}
          </Text>
        ) : null}
        <AppIcon name="chevron" size={16} color={colors.muted} />
      </View>
    </Pressable>
  );
}

export function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  const { styles } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={[styles.strong, styles.muted, { fontSize: 13, paddingHorizontal: 4 }]}>{title}</Text>
      <View style={[styles.card, { padding: 0, gap: 0, overflow: 'hidden' }]}>{children}</View>
    </View>
  );
}

export function StickyBar({
  label,
  value,
  ctaLabel,
  ctaIcon = 'check',
  disabled = false,
  busy = false,
  onPress,
}: {
  label: string;
  value: string;
  ctaLabel: string;
  ctaIcon?: IconName;
  disabled?: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  const { direction } = useLocale();
  const { colors, styles } = useTheme();
  return (
    <View
      style={{
        direction,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        paddingHorizontal: 14,
        paddingVertical: 10,
        backgroundColor: colors.solid,
        borderTopWidth: 1,
        borderTopColor: colors.border,
      }}
    >
      <View style={{ flexShrink: 1 }}>
        <Text style={[styles.text, styles.muted, { fontSize: 12 }]}>{label}</Text>
        <Text style={[styles.sectionHeading, { color: colors.ink, fontSize: 18 }]}>{value}</Text>
      </View>
      <View style={{ flex: 1, maxWidth: 230 }}>
        <Button icon={ctaIcon} label={ctaLabel} disabled={disabled} busy={busy} onPress={onPress} />
      </View>
    </View>
  );
}

export const westernDigits = (value: string) => value.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15));

export function wholeNumber(value: string, maximum: number, minimum = 0) {
  const normalized = westernDigits(value.trim());
  if (!/^\d+$/.test(normalized)) return undefined;
  const number = Number(normalized);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : undefined;
}
