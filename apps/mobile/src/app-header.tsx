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
  storeName,
  onBack,
  onAccountPress,
  onSearchPress,
  onOrdersPress,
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
  storeName?: string;
  onBack?: () => void;
  onAccountPress?: () => void;
  onSearchPress?: () => void;
  onOrdersPress?: () => void;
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
          {onAccountPress ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={storeName ?? t('account')}
              onPress={onAccountPress}
              style={({ pressed }) => [{ flexShrink: 1 }, pressed && { opacity: 0.85 }]}
            >
              <Glass elevated style={[layout.accountPill, { direction }]}>
                <View style={[layout.accountIcon, { backgroundColor: colors.selected }]}>
                  <AppIcon name="store" size={15} color={colors.primary} />
                </View>
                <Text numberOfLines={1} style={[styles.strong, { fontSize: 14, flexShrink: 1 }]}>
                  {storeName ? isolate(storeName) : t('brand')}
                </Text>
                <AppIcon name="expand" size={14} color={colors.muted} />
              </Glass>
            </Pressable>
          ) : (
            <Glass elevated style={[layout.brandPill, { direction }]}>
              <BrandMark />
              <Text style={styles.brand}>{t('brand')}</Text>
            </Glass>
          )}
          <View style={[layout.circleGroup, { direction }]}>
            {onSearchPress && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('search')}
                onPress={onSearchPress}
                style={({ pressed }) => [pressed && { opacity: 0.8 }]}
              >
                <Glass elevated style={layout.circleBtn}>
                  <AppIcon name="search" size={18} color={colors.ink} />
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
            {showLanguage && <EntryLanguage disabled={busy} />}
          </View>
        </View>

        {onAddressPress && (
          <View style={[layout.secondRow, { direction }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={addressLabel ? t('deliveryDestination', { address: addressLabel }) : t('pickAddress')}
              onPress={onAddressPress}
              style={({ pressed }) => [{ flex: 1, minWidth: 0 }, pressed && { opacity: 0.85 }]}
            >
              <Glass style={[layout.addressBar, { direction }]}>
                <View style={[layout.startGroup, { direction, flex: 1 }]}>
                  <AppIcon name="map" size={15} color={colors.primary} />
                  <Text
                    numberOfLines={1}
                    style={[styles.strong, layout.pillText, { color: colors.ink, flexShrink: 1 }]}
                  >
                    {addressLabel ? isolate(addressLabel) : t('pickAddress')}
                  </Text>
                </View>
                <AppIcon name="expand" size={14} color={colors.muted} />
              </Glass>
            </Pressable>

            {onCartPress && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('cart')}
                onPress={onCartPress}
                style={({ pressed }) => [pressed && { opacity: 0.85 }]}
              >
                <Glass elevated style={[layout.balancePill, { direction, borderColor: colors.warning }]}>
                  <AppIcon name="pack" size={14} color={colors.warning} />
                  <Text style={[styles.strong, { fontSize: 13, fontVariant: ['tabular-nums'] }]}>
                    {number(cartCount ?? 0)}
                  </Text>
                </Glass>
              </Pressable>
            )}

            {onOrdersPress && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('orders')}
                onPress={onOrdersPress}
                style={({ pressed }) => [pressed && { opacity: 0.85 }]}
              >
                <Glass style={layout.smallCircleBtn}>
                  <AppIcon name="history" size={16} color={colors.ink} />
                </Glass>
              </Pressable>
            )}
          </View>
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
    minHeight: 42,
  },
  accountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    minHeight: 42,
    maxWidth: 210,
  },
  accountIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  circleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  balancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    minHeight: 38,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  smallCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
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
