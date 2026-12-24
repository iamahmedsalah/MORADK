import { expectData, type CatalogSearchProduct } from '@moradk/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Image, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppIcon, type IconName } from './icons';
import { isolate, useLocale } from './locale';
import { Heading, Result } from './screens';
import { session } from './session';
import { Glass, useTheme } from './theme';
import { Button, Copy, InfoBadge } from './ui';

export const recommendationReasons = {
  featured: 'catalogFeatured',
  reorder: 'catalogReorder',
  similar: 'catalogSimilar',
  complementary: 'catalogComplementary',
} as const;

export function CatalogSearchBar({
  value,
  onChangeText,
  onSearch,
  onVoice,
  onFilter,
  filterCount = 0,
}: {
  value: string;
  onChangeText: (value: string) => void;
  onSearch: () => void;
  onVoice: () => void;
  onFilter?: () => void;
  filterCount?: number;
}) {
  const { t, direction, number } = useLocale();
  const { colors, styles } = useTheme();
  const [focused, setFocused] = useState(false);

  function search() {
    Keyboard.dismiss();
    onSearch();
  }

  return (
    <Glass
      elevated
      style={[
        layout.searchBar,
        {
          direction,
          borderColor: focused ? colors.primary : colors.hairline,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('search')}
        onPress={search}
        style={layout.searchIconBtn}
      >
        <AppIcon name="search" size={18} color={colors.muted} />
      </Pressable>
      <TextInput
        accessibilityLabel={t('search')}
        placeholder={t('searchProduct')}
        placeholderTextColor={colors.muted}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={search}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        returnKeyType="search"
        maxLength={80}
        style={[
          styles.text,
          layout.searchInput,
          { textAlign: Platform.OS === 'android' && direction === 'rtl' ? 'right' : 'left' },
        ]}
      />
      {onFilter && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('searchFilters')}
          onPress={() => {
            Keyboard.dismiss();
            onFilter();
          }}
          style={({ pressed }) => [
            layout.filterBtn,
            { backgroundColor: filterCount > 0 ? colors.selected : 'transparent' },
            pressed && { opacity: 0.8 },
          ]}
        >
          <AppIcon name="filter" size={17} color={filterCount > 0 ? colors.primary : colors.muted} />
          {filterCount > 0 && (
            <Text style={[styles.strong, { fontSize: 11, color: colors.primary }]}>{number(filterCount)}</Text>
          )}
        </Pressable>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('voiceSearch')}
        onPress={() => {
          Keyboard.dismiss();
          onVoice();
        }}
        style={({ pressed }) => [
          layout.voicePill,
          { direction, backgroundColor: colors.primary },
          pressed && { opacity: 0.88 },
        ]}
      >
        <AppIcon name="mic" size={15} color={colors.onPrimary} />
        <Text style={[styles.strong, { fontSize: 12, color: colors.onPrimary }]}>{t('voiceChip')}</Text>
      </Pressable>
    </Glass>
  );
}

export function QuickActionsStrip({
  onDepartments,
  onVoice,
  onCart,
  onOffers,
}: {
  onDepartments: () => void;
  onVoice: () => void;
  onCart?: () => void;
  onOffers: () => void;
}) {
  const { t, direction } = useLocale();
  const { colors, styles } = useTheme();
  const items: { key: string; icon: IconName; label: string; bg: string; fg: string; onPress: () => void }[] = [
    {
      key: 'departments',
      icon: 'grid',
      label: t('quickDepartments'),
      bg: colors.blueLayer,
      fg: colors.primary,
      onPress: onDepartments,
    },
    {
      key: 'offers',
      icon: 'offer',
      label: t('quickOffers'),
      bg: colors.mintLayer,
      fg: colors.good,
      onPress: onOffers,
    },
    {
      key: 'voice',
      icon: 'mic',
      label: t('quickVoice'),
      bg: colors.warningSurface,
      fg: colors.warning,
      onPress: onVoice,
    },
    ...(onCart
      ? [
          {
            key: 'cart',
            icon: 'cart' as IconName,
            label: t('quickCart'),
            bg: colors.selected,
            fg: colors.primary,
            onPress: onCart,
          },
        ]
      : []),
  ];

  return (
    <Glass style={[layout.quickStrip, { direction }]}>
      {items.map((item) => (
        <Pressable
          key={item.key}
          accessibilityRole="button"
          accessibilityLabel={item.label}
          onPress={item.onPress}
          style={({ pressed }) => [layout.quickTile, pressed && { opacity: 0.82 }]}
        >
          <View style={[layout.quickIconBox, { backgroundColor: item.bg }]}>
            <AppIcon name={item.icon} size={20} color={item.fg} />
          </View>
          <Text numberOfLines={1} style={[styles.strong, { fontSize: 11, color: colors.ink }]}>
            {item.label}
          </Text>
        </Pressable>
      ))}
    </Glass>
  );
}

export function CategoryChips({
  categories,
  selectedId,
  onSelect,
}: {
  categories: readonly { id: string; name: string; nameEn: string | null }[];
  selectedId?: string;
  onSelect: (id?: string) => void;
}) {
  const { t, language, direction } = useLocale();
  const { colors, styles } = useTheme();

  if (categories.length === 0) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[layout.chipRow, { direction }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: !selectedId }}
        onPress={() => onSelect(undefined)}
        style={[
          layout.chip,
          {
            backgroundColor: !selectedId ? colors.primary : colors.solid,
            borderColor: !selectedId ? colors.primary : colors.border,
          },
        ]}
      >
        <Text style={[styles.strong, { fontSize: 13, color: !selectedId ? colors.onPrimary : colors.ink }]}>
          {t('allCategories')}
        </Text>
      </Pressable>
      {categories.map((category) => {
        const active = selectedId === category.id;
        return (
          <Pressable
            key={category.id}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(category.id)}
            style={[
              layout.chip,
              {
                backgroundColor: active ? colors.primary : colors.solid,
                borderColor: active ? colors.primary : colors.border,
              },
            ]}
          >
            <Text style={[styles.strong, { fontSize: 13, color: active ? colors.onPrimary : colors.ink }]}>
              {language === 'en' ? (category.nameEn ?? category.name) : category.name}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function WholesaleBanner({ addressLabel }: { addressLabel?: string }) {
  const { t } = useLocale();
  const { colors, styles } = useTheme();
  return (
    <View style={[styles.feature, layout.banner, { backgroundColor: colors.selected }]}>
      <Text style={[styles.sectionHeading, { color: colors.primary }]}>
        {addressLabel
          ? t('wholesaleBannerTitle', { address: isolate(addressLabel) })
          : t('wholesaleBannerTitleDefault')}
      </Text>
      <Text style={[styles.text, { fontSize: 14, color: colors.ink }]}>{t('wholesaleBannerSubtitle')}</Text>
    </View>
  );
}

export function DepartmentTiles({
  categories,
  onSelect,
}: {
  categories: readonly { id: string; name: string; nameEn: string | null }[];
  onSelect: (id: string) => void;
}) {
  const { language, direction } = useLocale();
  const { colors, styles } = useTheme();
  return (
    <View style={[layout.deptGrid, { direction }]}>
      {categories.map((category, index) => (
        <Pressable
          key={category.id}
          accessibilityRole="button"
          onPress={() => onSelect(category.id)}
          style={({ pressed }) => [styles.card, layout.deptTile3Col, pressed && { opacity: 0.86 }]}
        >
          <View style={[layout.deptIcon, { backgroundColor: index % 2 === 0 ? colors.blueLayer : colors.mintLayer }]}>
            <AppIcon
              name={index % 2 === 0 ? 'pack' : 'catalog'}
              size={22}
              color={index % 2 === 0 ? colors.primary : colors.good}
            />
          </View>
          <Text numberOfLines={2} style={[styles.strong, styles.centerText, { fontSize: 12, lineHeight: 17 }]}>
            {language === 'en' ? (category.nameEn ?? category.name) : category.name}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function ProductArtwork({
  image,
  large = false,
  packLabel,
}: {
  image: CatalogSearchProduct['image'];
  large?: boolean;
  packLabel?: string;
}) {
  const { styles, colors } = useTheme();
  const [failedImage, setFailedImage] = useState<string>();
  const validImage = image && image.url !== failedImage;

  if (large) {
    return validImage ? (
      <Image
        source={{ uri: image.url }}
        accessibilityLabel={image.alt}
        resizeMode="contain"
        onError={() => setFailedImage(image.url)}
        style={[styles.productArtwork, { height: 152, backgroundColor: colors.blueLayer }]}
      />
    ) : (
      <View style={[styles.productArtwork, layout.largeArt, { backgroundColor: colors.blueLayer }]}>
        <AppIcon name="pack" color={colors.primary} size={40} />
        {packLabel ? <Text style={[styles.strong, { fontSize: 13, color: colors.primary }]}>{packLabel}</Text> : null}
      </View>
    );
  }

  return validImage ? (
    <Image
      source={{ uri: image.url }}
      accessibilityLabel={image.alt}
      resizeMode="contain"
      onError={() => setFailedImage(image.url)}
      style={[layout.thumb, { backgroundColor: colors.blueLayer }]}
    />
  ) : (
    <View style={[layout.thumb, { backgroundColor: colors.blueLayer }]}>
      <AppIcon name="pack" color={colors.primary} size={26} />
      {packLabel ? (
        <Text numberOfLines={1} style={[styles.strong, { fontSize: 11, color: colors.primary }]}>
          {packLabel}
        </Text>
      ) : null}
    </View>
  );
}

export function CatalogTile({
  product,
  select,
  reason,
}: {
  product: CatalogSearchProduct;
  select: () => void;
  reason?: keyof typeof recommendationReasons;
}) {
  const { t, language, direction, number, amount, unit } = useLocale();
  const { styles, colors } = useTheme();
  const offer = product.offer;
  const packUnit = offer ? unit(offer.saleUnit) : undefined;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={select}
      style={({ pressed }) => [styles.card, layout.productCard, pressed && { opacity: 0.94 }]}
    >
      <View style={[layout.cardTop, { direction }]}>
        <ProductArtwork image={product.image} packLabel={packUnit} />
        <View style={layout.cardInfo}>
          <Copy strong>{language === 'en' ? (product.nameEn ?? product.name) : product.name}</Copy>
          <View style={[styles.row, { gap: 5 }]}>
            <AppIcon name="store" size={14} color={colors.muted} />
            <Text numberOfLines={1} style={[styles.text, styles.muted, { fontSize: 13, flexShrink: 1 }]}>
              {isolate(product.brand)} ·{' '}
              {isolate(language === 'en' ? (product.categoryEn ?? product.category) : product.category)}
            </Text>
          </View>
          <View style={styles.row}>
            {reason && <InfoBadge icon="catalog" tone="good" label={t(recommendationReasons[reason])} />}
            {offer && (
              <View style={[layout.metaPill, { backgroundColor: colors.mintLayer }]}>
                <Text style={[styles.strong, { fontSize: 11, color: colors.good }]}>
                  {t('catalogPack', { count: number(offer.unitsPerPack) })} ·{' '}
                  {t('minimumOrderPacks', { count: number(offer.minimumPacks) })}
                </Text>
              </View>
            )}
          </View>
        </View>
      </View>

      <View style={styles.rule} />

      <View style={[styles.spread, { direction, flexWrap: 'nowrap', gap: 10 }]}>
        <View style={{ flexShrink: 1 }}>
          {offer ? (
            <>
              <Text style={[styles.sectionHeading, { color: colors.ink, fontSize: 19 }]}>
                {isolate(amount(offer.unitPriceMinor))}
              </Text>
              <Text style={[styles.text, styles.muted, { fontSize: 12 }]}>
                {t('perPack', { unit: unit(offer.saleUnit) })} · {t(offer.taxIncluded ? 'taxIncluded' : 'beforeTax')}
              </Text>
            </>
          ) : (
            <Copy muted>{t('showOffers')}</Copy>
          )}
        </View>
        <Button icon="plus" label={t('seeProduct')} onPress={select} />
      </View>
    </Pressable>
  );
}

export function ProductCollections({
  addressId,
  productId,
  onProduct,
}: {
  addressId: string;
  productId?: string;
  onProduct: (item: CatalogSearchProduct) => void;
}) {
  const { t, language, direction, amount, unit } = useLocale();
  const { styles, colors } = useTheme();
  const result = useQuery({
    queryKey: ['catalog-recommendations', addressId, productId],
    staleTime: 30000,
    queryFn: async ({ signal }) =>
      expectData(
        await session.api.GET('/catalog/recommendations', {
          signal,
          params: { query: { addressId, productId } },
        }),
      ),
  });
  if (result.data?.items.length === 0) return null;
  return (
    <>
      <Heading section title={t(productId ? 'productIdeas' : 'popularInArea')} />
      <Result result={result} cached={!!result.data}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[layout.recShelf, { direction }]}
        >
          {result.data?.items.map((product) => {
            const offer = product.offer;
            const packUnit = offer ? unit(offer.saleUnit) : undefined;
            return (
              <Pressable
                key={product.id}
                accessibilityRole="button"
                onPress={() => onProduct(product)}
                style={({ pressed }) => [styles.card, layout.recCard, pressed && { opacity: 0.9 }]}
              >
                <ProductArtwork image={product.image} packLabel={packUnit} />
                {product.reason && (
                  <InfoBadge icon="offer" tone="good" label={t(recommendationReasons[product.reason])} />
                )}
                <Text numberOfLines={2} style={[styles.strong, { fontSize: 13, lineHeight: 19 }]}>
                  {language === 'en' ? (product.nameEn ?? product.name) : product.name}
                </Text>
                <View style={[styles.spread, { direction, marginTop: 'auto', flexWrap: 'nowrap' }]}>
                  <Text style={[styles.strong, { fontSize: 15, color: colors.ink, flexShrink: 1 }]}>
                    {offer ? isolate(amount(offer.unitPriceMinor)) : t('showOffers')}
                  </Text>
                  <View style={[layout.miniAdd, { backgroundColor: colors.primary }]}>
                    <AppIcon name="plus" size={16} color={colors.onPrimary} />
                  </View>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </Result>
    </>
  );
}

const layout = StyleSheet.create({
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderRadius: 999,
    paddingHorizontal: 8,
    gap: 6,
  },
  searchIconBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 8,
    fontSize: 15,
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    minHeight: 34,
    borderRadius: 999,
  },
  voicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    minHeight: 36,
  },
  quickStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 22,
    gap: 6,
  },
  quickTile: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  quickIconBox: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deptGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  deptTile3Col: {
    flexBasis: '31%',
    flexGrow: 1,
    minWidth: 96,
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    gap: 6,
  },
  recShelf: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 2,
  },
  recCard: {
    width: 174,
    padding: 12,
    gap: 8,
  },
  miniAdd: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    minHeight: 38,
    justifyContent: 'center',
  },
  banner: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 4,
    borderRadius: 22,
  },
  deptTile: {
    padding: 14,
    gap: 8,
    alignItems: 'flex-start',
  },
  deptIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  largeArt: {
    height: 132,
    gap: 8,
    borderRadius: 18,
  },
  thumb: {
    width: 68,
    height: 68,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 4,
  },
  productCard: {
    padding: 14,
    gap: 10,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardInfo: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  metaPill: {
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 999,
  },
  cardStack: {
    gap: 12,
  },
});
