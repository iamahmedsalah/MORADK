import { useRef, useState, type ComponentRef, type Ref, type ReactNode } from 'react';
import { Pressable, Text, TextInput, View, type TextInputProps } from 'react-native';

import { BrandLoadingMark } from './brand-loading';
import { AppIcon, type IconName } from './icons';
import { useLocale, type Language } from './locale';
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

export function InfoBadge({ icon, label, warning = false }: { icon: IconName; label: string; warning?: boolean }) {
  const { styles, colors } = useTheme();
  const color = warning ? colors.warning : colors.ink;
  return (
    <View style={[styles.badge, warning && { backgroundColor: colors.warningSurface }]}>
      <AppIcon name={icon} color={color} />
      <Text style={[styles.strong, { flexShrink: 1, color }]}>{label}</Text>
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
  const unavailable = disabled || busy;
  return (
    <Pressable
      ref={buttonRef}
      accessibilityRole={tab ? 'tab' : 'button'}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: unavailable, selected, busy, expanded }}
      disabled={unavailable}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        tab && styles.tabButton,
        iconOnly && styles.iconButton,
        light && styles.buttonLight,
        selected && styles.buttonSelected,
        pressed && styles.buttonPressed,
        disabled && !busy && styles.buttonDisabled,
      ]}
    >
      {busy ? (
        <BrandLoadingMark size={20} monochrome={light || selected ? colors.ink : colors.onPrimary} />
      ) : icon ? (
        <AppIcon
          name={icon}
          size={tab || iconOnly ? 22 : 18}
          color={tab && selected ? colors.primary : light || selected ? colors.ink : colors.onPrimary}
        />
      ) : null}
      {!iconOnly && (
        <Text
          style={[
            styles.buttonText,
            ltr && { writingDirection: 'ltr' },
            (light || selected) && styles.buttonTextDark,
            tab && styles.tabText,
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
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

export function Skeleton() {
  const { t } = useLocale();
  const { colors, styles } = useTheme();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t('loading')} style={styles.card}>
      {[65, 92, 46].map((width, index) => (
        <View
          key={width}
          style={{ height: index === 0 ? 24 : 14, borderRadius: 8, width: `${width}%`, backgroundColor: colors.border }}
        />
      ))}
    </View>
  );
}

export function Problem({ error, retry }: { error: unknown; retry?: () => void }) {
  const { styles } = useTheme();
  const { problem, t } = useLocale();
  return (
    <View style={styles.card}>
      <Text accessibilityRole="alert" style={[styles.text, styles.error]}>
        {error instanceof Error && (error.name === 'AbortError' || error instanceof TypeError)
          ? t('networkUnavailable')
          : problem(error)}
      </Text>
      {error instanceof Error && (error.name === 'AbortError' || error instanceof TypeError) && (
        <Copy muted>{t('networkRetry')}</Copy>
      )}
      {retry && <Button label={t('retry')} icon="refresh" light onPress={retry} />}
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

export const westernDigits = (value: string) => value.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15));

export function wholeNumber(value: string, maximum: number, minimum = 0) {
  const normalized = westernDigits(value.trim());
  if (!/^\d+$/.test(normalized)) return undefined;
  const number = Number(normalized);
  return Number.isSafeInteger(number) && number >= minimum && number <= maximum ? number : undefined;
}
