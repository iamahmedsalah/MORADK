import { expectData, type CatalogSearchProduct } from '@moradk/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Image, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppIcon } from './icons';
import { isolate, useLocale } from './locale';
import { Heading, Result } from './screens';
import { session } from './session';
import { useTheme } from './theme';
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
}: {
  value: string;
  onChangeText: (value: string) => void;
  onSearch: () => void;
  onVoice: () => void;
}) {
  const { t, direction } = useLocale();
  const { colors, styles } = useTheme();
  const [focused, setFocused] = useState(false);

  function search() {
    Keyboard.dismiss();
    onSearch();
  }

  return (
    <View
      style={[
        layout.searchBar,
        {
          direction,
          backgroundColor: colors.solid,
          borderColor: focused ? colors.primary : colors.border,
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('voiceSearch')}
        onPress={() => {
          Keyboard.dismiss();
          onVoice();
        }}
        style={({ pressed }) => [
          layout.voicePill,
          { direction, backgroundColor: colors.selected },
          pressed && { opacity: 0.85 },
        ]}
      >
        <AppIcon name="mic" size={16} color={colors.primary} />
        <Text style={[styles.strong, { fontSize: 13, color: colors.primary }]}>{t('voiceChip')}</Text>
      </Pressable>
    </View>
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
  const { language } = useLocale();
  const { colors, styles } = useTheme();
  return (
    <View style={styles.productGrid}>
      {categories.map((category) => (
        <Pressable
          key={category.id}
          accessibilityRole="button"
          onPress={() => onSelect(category.id)}
          style={({ pressed }) => [styles.card, styles.productTile, layout.deptTile, pressed && { opacity: 0.88 }]}
        >
          <View style={[layout.deptIcon, { backgroundColor: colors.blueLayer }]}>
            <AppIcon name="catalog" size={22} color={colors.primary} />
          </View>
          <Copy strong>{language === 'en' ? (category.nameEn ?? category.name) : category.name}</Copy>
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
  const { t } = useLocale();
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
        <View style={layout.cardStack}>
          {result.data?.items.map((product) => (
            <CatalogTile key={product.id} product={product} reason={product.reason} select={() => onProduct(product)} />
          ))}
        </View>
      </Result>
    </>
  );
}

const layout = StyleSheet.create({
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderRadius: 16,
    borderWidth: 1,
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
  voicePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 12,
    minHeight: 36,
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
