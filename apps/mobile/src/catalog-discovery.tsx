import { expectData, type CatalogSearchProduct } from '@moradk/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  Image,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';

import { AppIcon, type IconName } from './icons';
import { isolate, useLocale } from './locale';
import { Heading, Result } from './screens';
import { session } from './session';
import { useTheme } from './theme';
import { Copy } from './ui';

export function categoryIcon(name: string, nameEn?: string | null): IconName {
  const text = `${name} ${nameEn ?? ''}`.toLowerCase();
  if (/زيت|سمن|oil|ghee|butter/.test(text)) return 'droplets';
  if (/أرز|ارز|سكر|دقيق|مكرونة|بقول|rice|sugar|flour|pasta|grain/.test(text)) return 'wheat';
  if (/ألبان|البان|جبن|حليب|لبن|dairy|milk|cheese/.test(text)) return 'milk';
  if (/مشروب|عصير|مياه|شاي|قهوة|drink|beverage|juice|water|tea|coffee/.test(text)) return 'cupSoda';
  if (/بسكويت|حلويات|شيكولاتة|شيبسي|snack|sweet|biscuit|candy/.test(text)) return 'cookie';
  if (/منظف|صابون|نظافة|clean|detergent|soap/.test(text)) return 'sparkles';
  return 'pack';
}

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
        style={layout.catCircleWrap}
      >
        <View
          style={[
            layout.catCircle,
            {
              backgroundColor: !selectedId ? colors.primary : colors.solid,
              borderColor: !selectedId ? colors.primary : colors.border,
            },
          ]}
        >
          <AppIcon name="grid" size={20} color={!selectedId ? colors.onPrimary : colors.primary} />
        </View>
        <Text
          numberOfLines={1}
          style={[
            styles.strong,
            { fontSize: 11, color: !selectedId ? colors.primary : colors.ink, textAlign: 'center' },
          ]}
        >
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
            style={layout.catCircleWrap}
          >
            <View
              style={[
                layout.catCircle,
                {
                  backgroundColor: active ? colors.primary : colors.solid,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <AppIcon
                name={categoryIcon(category.name, category.nameEn)}
                size={20}
                color={active ? colors.onPrimary : colors.primary}
              />
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.strong,
                { fontSize: 11, color: active ? colors.primary : colors.ink, textAlign: 'center' },
              ]}
            >
              {language === 'en' ? (category.nameEn ?? category.name) : category.name}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function WholesaleBanner({ addressLabel }: { addressLabel?: string }) {
  const { t, direction } = useLocale();
  const { colors, styles } = useTheme();
  return (
    <View style={[styles.feature, layout.banner, { direction, backgroundColor: colors.selected }]}>
      <View style={[layout.bannerIcon, { backgroundColor: colors.solid }]}>
        <AppIcon name="percent" size={18} color={colors.primary} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text numberOfLines={1} style={[styles.strong, { fontSize: 15, color: colors.primary }]}>
          {addressLabel
            ? t('wholesaleBannerTitle', { address: isolate(addressLabel) })
            : t('wholesaleBannerTitleDefault')}
        </Text>
        <Text numberOfLines={1} style={[styles.text, { fontSize: 12, color: colors.ink }]}>
          {t('wholesaleBannerSubtitle')}
        </Text>
      </View>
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
            <AppIcon name={categoryIcon(category.name, category.nameEn)} size={20} color={colors.primary} />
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
  const { fontScale, width } = useWindowDimensions();
  const offer = product.offer;
  const packUnit = offer ? unit(offer.saleUnit) : undefined;
  const fullWidth = fontScale > 1.3 || width < 340;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={select}
      style={({ pressed }) => [
        styles.card,
        styles.productTile,
        layout.gridCard,
        fullWidth && { flexBasis: '100%' },
        pressed && { opacity: 0.92 },
      ]}
    >
      <View style={[layout.gridPhoto, { backgroundColor: colors.background }]}>
        <ProductArtwork image={product.image} packLabel={packUnit} />
        {reason && (
          <View style={[layout.reasonTag, { backgroundColor: colors.goodSurface }]}>
            <Text numberOfLines={1} style={[styles.strong, { fontSize: 10, color: colors.good }]}>
              {t(recommendationReasons[reason])}
            </Text>
          </View>
        )}
      </View>

      <Text numberOfLines={2} style={[styles.strong, { fontSize: 14, color: colors.ink, lineHeight: 20 }]}>
        {language === 'en' ? (product.nameEn ?? product.name) : product.name}
      </Text>

      <Text numberOfLines={1} style={[styles.text, styles.muted, { fontSize: 11 }]}>
        {isolate(product.brand)}
        {offer ? ` · ${t('catalogPack', { count: number(offer.unitsPerPack) })}` : ''}
      </Text>

      <View style={[styles.spread, { direction, flexWrap: 'nowrap', marginTop: 'auto', paddingTop: 4 }]}>
        <View style={{ flexShrink: 1 }}>
          {offer ? (
            <>
              <Text numberOfLines={1} style={[styles.strong, { fontSize: 15, color: colors.ink }]}>
                {isolate(amount(offer.unitPriceMinor))}
              </Text>
              <Text numberOfLines={1} style={[styles.text, styles.muted, { fontSize: 10 }]}>
                {t('perPack', { unit: unit(offer.saleUnit) })}
              </Text>
            </>
          ) : (
            <Text style={[styles.text, styles.muted, { fontSize: 12 }]}>{t('showOffers')}</Text>
          )}
        </View>
        <View style={[layout.quickAdd, { backgroundColor: colors.primary }]}>
          <AppIcon name="plus" size={16} color={colors.onPrimary} />
        </View>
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
  const { styles } = useTheme();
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
        <View style={styles.productGrid}>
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
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 4,
  },
  catCircleWrap: {
    width: 68,
    alignItems: 'center',
    gap: 5,
  },
  catCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridCard: {
    padding: 10,
    gap: 6,
  },
  gridPhoto: {
    height: 92,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  reasonTag: {
    position: 'absolute',
    top: 6,
    start: 6,
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 6,
  },
  quickAdd: {
    width: 34,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderRadius: 999,
    borderWidth: 1,
    minHeight: 36,
    justifyContent: 'center',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 10,
    borderRadius: 18,
  },
  bannerIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deptTile: {
    padding: 12,
    gap: 6,
    alignItems: 'flex-start',
  },
  deptIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  largeArt: {
    height: 124,
    gap: 6,
    borderRadius: 16,
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 4,
  },
  productCard: {
    padding: 12,
    gap: 8,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  cardInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  metaPill: {
    paddingVertical: 2,
    paddingHorizontal: 7,
    borderRadius: 999,
  },
  cardStack: {
    gap: 10,
  },
});
