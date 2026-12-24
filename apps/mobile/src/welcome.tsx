import * as SecureStore from 'expo-secure-store';
import { useMemo, useRef, useState } from 'react';
import { Image, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from './icons';
import { useLocale } from './locale';
import { MotionCard, MotionScene } from './motion';
import { useTheme } from './theme';
import { Button } from './ui';
import { TextAction } from './ui';

const lightMark = require('../assets/brand/logo-mark.png');
const darkMark = require('../assets/brand/logo-mark-dark.png');
const introKey = 'moradk.introduction.v1';
const slides = [
  ['welcomeTitle', 'welcomeSubtitle', null],
  ['introCompare', 'introCompareDescription', 'compare'],
  ['introOrder', 'introOrderDescription', 'delivery'],
] as const;

export async function introductionSeen() {
  return (await SecureStore.getItemAsync(introKey).catch(() => null)) === 'seen';
}

export const saveIntroduction = () => SecureStore.setItemAsync(introKey, 'seen');

export function BrandMark({ large = false }: { large?: boolean }) {
  const { styles, dark } = useTheme();
  return (
    <Image
      source={dark ? darkMark : lightMark}
      style={large ? layout.heroMark : styles.logo}
      resizeMode="contain"
      accessible={false}
    />
  );
}

export function EntryLanguage({ disabled = false }: { disabled?: boolean }) {
  const { t, language, changeLanguage } = useLocale();
  const { styles } = useTheme();
  const changing = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const next = language === 'ar' ? 'en' : 'ar';
  const label = next === 'en' ? 'English' : 'العربية';

  async function toggle() {
    if (changing.current) return;
    changing.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await changeLanguage(next);
    } catch {
      setFailed(true);
    } finally {
      changing.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={layout.language}>
      <Button
        icon="language"
        label={label}
        accessibilityLabel={t('entryLanguage') + ' · ' + label}
        light
        disabled={busy || disabled}
        onPress={() => void toggle()}
      />
      {failed && (
        <Text accessibilityRole="alert" style={[styles.text, styles.error]}>
          {t('languageFailed')}
        </Text>
      )}
    </View>
  );
}

export function Welcome({
  onLogin,
  onRegister,
  onPreview,
}: {
  onLogin: () => void;
  onRegister: () => void;
  onPreview?: () => void;
}) {
  const { t, direction } = useLocale();
  const { colors, styles } = useTheme();
  const [role, setRole] = useState<'buyer' | 'supplier'>('buyer');
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, layout.page]}>
      <EntryLanguage />
      <MotionCard>
        <View style={[styles.card, layout.hero]}>
          <BrandMark large />
          <Text style={[styles.brand, layout.center]}>{t('brand')}</Text>
          <Text accessibilityRole="header" style={[styles.heading, layout.center]}>
            {t('welcomeTitle')}
          </Text>
          <Text style={[styles.text, styles.muted, layout.center]}>{t('welcomeSubtitle')}</Text>
        </View>
      </MotionCard>

      <MotionCard delay={60}>
        <View style={{ gap: 8 }}>
          <Text style={[styles.strong, styles.muted, { fontSize: 13 }]}>{t('roleChooseTitle')}</Text>
          <View style={{ gap: 8 }}>
            {(
              [
                ['buyer', 'store', 'roleBuyerTitle', 'roleBuyerSubtitle'],
                ['supplier', 'delivery', 'roleSupplierTitle', 'roleSupplierSubtitle'],
              ] as const
            ).map(([key, icon, titleKey, subKey]) => {
              const selected = role === key;
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setRole(key)}
                  style={[
                    styles.card,
                    {
                      direction,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      borderColor: selected ? colors.primary : colors.border,
                      borderWidth: selected ? 1.5 : 1,
                      backgroundColor: selected ? colors.selected : colors.solid,
                    },
                  ]}
                >
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: selected ? colors.primary : colors.background,
                    }}
                  >
                    <AppIcon name={icon} size={20} color={selected ? colors.onPrimary : colors.primary} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text style={[styles.strong, { color: colors.ink }]}>{t(titleKey)}</Text>
                    <Text style={[styles.text, styles.muted, { fontSize: 13 }]}>{t(subKey)}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          {role === 'supplier' && (
            <View style={[styles.alertBanner, { backgroundColor: colors.selected }]}>
              <Text style={[styles.text, { fontSize: 13, color: colors.ink }]}>{t('supplierOnboardHint')}</Text>
            </View>
          )}
        </View>
      </MotionCard>

      {role === 'buyer' ? (
        <>
          <Button icon="login" label={t('signIn')} onPress={onLogin} />
          <Button icon="addAccount" light label={t('createAccount')} onPress={onRegister} />
        </>
      ) : (
        <Button icon="login" label={t('signIn')} onPress={onLogin} />
      )}
      {onPreview && <TextAction icon="catalog" label={t('uiPreview')} onPress={onPreview} />}
    </ScrollView>
  );
}

export function Introduction({ reduced, onDone }: { reduced: boolean; onDone: () => void }) {
  const { t, direction, number } = useLocale();
  const { colors, styles } = useTheme();
  const [{ page, forward }, setSlide] = useState({ page: 0, forward: true });

  function move(delta: -1 | 1) {
    setSlide((current) => {
      const page = Math.min(slides.length - 1, Math.max(0, current.page + delta));
      return page === current.page ? current : { page, forward: delta === 1 };
    });
  }

  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_, gesture) =>
          Math.abs(gesture.dx) >= 16 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.4,
        onPanResponderRelease: (_, gesture) => {
          if (Math.abs(gesture.dx) < 45) return;
          const advance = direction === 'rtl' ? gesture.dx > 0 : gesture.dx < 0;
          move(advance ? 1 : -1);
        },
      }),
    [direction],
  );
  const last = page === slides.length - 1;
  const [title, description, icon] = slides[page];

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, layout.page]}>
      <EntryLanguage />
      <View style={layout.slide} {...swipe.panHandlers}>
        <MotionScene scene={String(page)} direction={direction} reduced={reduced} fromEnd={forward}>
          <View style={layout.hero}>
            {icon ? (
              <View style={[layout.featureIcon, { backgroundColor: colors.selected }]}>
                <AppIcon name={icon} color={colors.primary} size={48} />
              </View>
            ) : (
              <BrandMark large />
            )}
            <Text accessibilityRole="header" style={[styles.heading, layout.center]}>
              {t(title)}
            </Text>
            <Text style={[styles.text, styles.muted, layout.center]}>{t(description)}</Text>
          </View>
        </MotionScene>
      </View>
      <View
        style={[styles.row, layout.indicators]}
        accessible
        accessibilityLiveRegion="polite"
        accessibilityLabel={t('introPage', { current: number(page + 1), total: number(slides.length) })}
      >
        {slides.map(([key], index) => (
          <View key={key} style={[layout.dot, { backgroundColor: page === index ? colors.primary : colors.border }]} />
        ))}
      </View>
      <Button
        icon={last ? 'check' : 'next'}
        label={t(last ? 'introDone' : 'next')}
        onPress={last ? onDone : () => move(1)}
      />
      {page > 0 && <Button icon="back" light label={t('back')} onPress={() => move(-1)} />}
      {page < slides.length - 1 && <Button light label={t('introSkip')} onPress={onDone} />}
    </ScrollView>
  );
}

const layout = StyleSheet.create({
  page: { flexGrow: 1 },
  hero: { alignItems: 'center', justifyContent: 'center', flexGrow: 1, gap: 12, padding: 12, paddingVertical: 36 },
  heroMark: { width: 116, height: 102, marginBottom: 8 },
  featureIcon: {
    width: 102,
    height: 102,
    borderRadius: 30,
    marginBottom: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  language: { alignSelf: 'flex-start', gap: 4 },
  slide: { flexGrow: 1, minHeight: 260 },
  center: { textAlign: 'center' },
  indicators: { justifyContent: 'center', paddingBottom: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
