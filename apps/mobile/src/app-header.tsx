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
  showLanguage?: boolean;
  busy?: boolean;
}) {
  const { t, direction, number } = useLocale();
  const { colors, styles } = useTheme();

  if (mode === 'brand') {
    return (
      <Glass style={[styles.header, layout.bar, { direction }]}>
        <View style={[layout.startGroup, { direction }]}>
          <BrandMark />
          <Text style={styles.brand}>{t('brand')}</Text>
        </View>
        {onAddressPress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={addressLabel ? t('deliveryDestination', { address: addressLabel }) : t('pickAddress')}
            onPress={onAddressPress}
            style={({ pressed }) => [
              layout.addressPill,
              { direction, backgroundColor: colors.selected },
              pressed && { opacity: 0.85 },
            ]}
          >
            <AppIcon name="map" size={14} color={colors.primary} />
            <Text numberOfLines={1} style={[styles.strong, layout.pillText, { color: colors.primary }]}>
              {addressLabel ? isolate(addressLabel) : t('pickAddress')}
            </Text>
            <AppIcon name="expand" size={14} color={colors.primary} />
          </Pressable>
        ) : showLanguage ? (
          <EntryLanguage disabled={busy} />
        ) : null}
      </Glass>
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
