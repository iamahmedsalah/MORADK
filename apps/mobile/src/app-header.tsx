import { expectData } from '@moradk/api-client';
import { useQuery } from '@tanstack/react-query';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AppIcon } from './icons';
import { isolate, useLocale } from './locale';
import { session } from './session';
import { Glass, useTheme } from './theme';
import { BrandMark, EntryLanguage } from './welcome';

export function useCartBadgeCount(enabled = true) {
  const query = useQuery({
    queryKey: ['cart'],
    enabled,
    staleTime: 15000,
    queryFn: async ({ signal }) => expectData(await session.api.GET('/cart', { signal })),
  });
  return query.data?.lines.reduce((sum, line) => sum + line.packs, 0) ?? 0;
}

export function AppHeader({
  mode = 'brand',
  title,
  onBack,
  addressLabel,
  onAddressPress,
  cartCount,
  onCartPress,
  onVoicePress,
  showLanguage = false,
  busy = false,
}: {
  mode?: 'brand' | 'subpage';
  title?: string;
  onBack?: () => void;
  addressLabel?: string;
  onAddressPress?: () => void;
  cartCount?: number;
  onCartPress?: () => void;
  onVoicePress?: () => void;
  showLanguage?: boolean;
  busy?: boolean;
}) {
  const { t, direction, number } = useLocale();
  const { colors, styles } = useTheme();

  if (mode === 'brand') {
    return (
      <View style={[layout.brandWrap, { direction }]}>
        <View style={[layout.topRow, { direction }]}>
          <Glass elevated style={[layout.brandPill, { direction }]}>
            <BrandMark />
            <Text style={styles.brand}>{t('brand')}</Text>
          </Glass>
          <View style={[layout.circleGroup, { direction }]}>
            {onVoicePress && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('voiceSearch')}
                onPress={onVoicePress}
                style={({ pressed }) => [pressed && { opacity: 0.8 }]}
              >
                <Glass elevated style={layout.circleBtn}>
                  <AppIcon name="mic" size={18} color={colors.primary} />
                </Glass>
              </Pressable>
            )}
            {onCartPress && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('cart')}
                onPress={onCartPress}
                style={({ pressed }) => [pressed && { opacity: 0.8 }]}
              >
                <Glass elevated style={layout.circleBtn}>
                  <AppIcon name="cart" size={18} color={colors.ink} />
                  {cartCount !== undefined && cartCount > 0 && (
                    <View style={[layout.dotBadge, { backgroundColor: colors.primary }]}>
                      <Text style={[styles.strong, layout.dotText, { color: colors.onPrimary }]}>
                        {number(cartCount)}
                      </Text>
                    </View>
                  )}
                </Glass>
              </Pressable>
            )}
            {showLanguage && <EntryLanguage disabled={busy} />}
          </View>
        </View>
        {onAddressPress && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={addressLabel ? t('deliveryDestination', { address: addressLabel }) : t('pickAddress')}
            onPress={onAddressPress}
            style={({ pressed }) => [pressed && { opacity: 0.85 }]}
          >
            <Glass style={[layout.addressBar, { direction }]}>
              <View style={[layout.startGroup, { direction, flex: 1 }]}>
                <AppIcon name="map" size={15} color={colors.primary} />
                <Text numberOfLines={1} style={[styles.strong, layout.pillText, { color: colors.ink, flexShrink: 1 }]}>
                  {addressLabel ? isolate(addressLabel) : t('pickAddress')}
                </Text>
              </View>
              <AppIcon name="expand" size={15} color={colors.muted} />
            </Glass>
          </Pressable>
        )}
      </View>
    );
  }

  return (
    <Glass style={[styles.header, layout.bar, { direction }]}>
      <View style={[layout.startGroup, layout.subStart, { direction }]}>
        {onBack && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('back')}
            disabled={busy}
            onPress={onBack}
            style={({ pressed }) => [
              layout.backBtn,
              {
                backgroundColor: colors.solid,
                borderColor: colors.border,
              },
              pressed && { opacity: 0.85 },
              busy && { opacity: 0.55 },
            ]}
          >
            <AppIcon name="back" size={18} color={colors.ink} />
          </Pressable>
        )}
        {title ? (
          <Text accessibilityRole="header" numberOfLines={1} style={[styles.sectionHeading, layout.titleText]}>
            {title}
          </Text>
        ) : null}
      </View>
      {showLanguage ? (
        <EntryLanguage disabled={busy} />
      ) : onCartPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('cart')}
          onPress={onCartPress}
          style={({ pressed }) => [
            layout.cartPill,
            { direction, backgroundColor: colors.selected },
            pressed && { opacity: 0.85 },
          ]}
        >
          <AppIcon name="cart" size={16} color={colors.primary} />
          {cartCount !== undefined && cartCount > 0 && (
            <Text style={[styles.strong, layout.pillText, { color: colors.primary }]}>{number(cartCount)}</Text>
          )}
        </Pressable>
      ) : null}
    </Glass>
  );
}

const layout = StyleSheet.create({
  brandWrap: {
    gap: 8,
    marginBottom: 4,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  brandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    minHeight: 44,
  },
  circleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotBadge: {
    position: 'absolute',
    top: 4,
    end: 4,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotText: {
    fontSize: 10,
    lineHeight: 14,
  },
  addressBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    minHeight: 40,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  startGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  subStart: {
    flex: 1,
    minWidth: 0,
  },
  titleText: {
    flex: 1,
    minWidth: 0,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addressPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    maxWidth: 185,
  },
  cartPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    minHeight: 38,
  },
  pillText: {
    fontSize: 13,
    flexShrink: 1,
  },
});
