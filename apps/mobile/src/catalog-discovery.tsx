import { expectData, type CatalogSearchProduct } from '@moradk/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Image, Keyboard, View, Text, useWindowDimensions } from 'react-native';

import { AppIcon } from './icons';
import { isolate, useLocale } from './locale';
import { Heading, Result } from './screens';
import { session } from './session';
import { useTheme } from './theme';
import { Button, Copy, InfoBadge, Field } from './ui';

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
  const { t } = useLocale();
  function search() {
    Keyboard.dismiss();
    onSearch();
  }
  return (
    <Field
      label={t('search')}
      placeholder={t('searchProduct')}
      value={value}
      onChangeText={onChangeText}
      onSubmitEditing={search}
      returnKeyType="search"
      maxLength={80}
      embeddedActions
      trailing={
        <>
          <Button
            icon="mic"
            iconOnly
            light
            label={t('voiceSearch')}
            onPress={() => {
              Keyboard.dismiss();
              onVoice();
            }}
          />
          <Button icon="search" iconOnly label={t('search')} onPress={search} />
        </>
      }
    />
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
  const { styles } = useTheme();
  return (
    <View style={styles.productGrid}>
      {categories.map((category) => (
        <View key={category.id} style={styles.productTile}>
          <Button
            label={language === 'en' ? (category.nameEn ?? category.name) : category.name}
            light
            onPress={() => onSelect(category.id)}
          />
        </View>
      ))}
    </View>
  );
}

export function ProductArtwork({ image, large = false }: { image: CatalogSearchProduct['image']; large?: boolean }) {
  const { styles, colors } = useTheme();
  const [failedImage, setFailedImage] = useState<string>();
  return image && image.url !== failedImage ? (
    <Image
      source={{ uri: image.url }}
      accessibilityLabel={image.alt}
      resizeMode="contain"
      onError={() => setFailedImage(image.url)}
      style={[styles.productArtwork, { height: large ? 176 : 96, backgroundColor: colors.selected }]}
    />
  ) : (
    <View style={[styles.productArtwork, { backgroundColor: colors.selected }]}>
      <AppIcon name="catalog" color={colors.primary} size={34} />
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
  const { t, language, number, amount, unit } = useLocale();
  const { styles, colors } = useTheme();
  const { fontScale, width } = useWindowDimensions();

  const offer = product.offer;
  return (
    <View
      style={[
        styles.card,
        styles.productTile,
        { padding: 12, gap: 8 },
        (fontScale > 1.2 || width < 360) && { flexBasis: '100%' },
      ]}
    >
      <ProductArtwork image={product.image} />
      <Copy strong>{language === 'en' ? (product.nameEn ?? product.name) : product.name}</Copy>
      <Copy muted>
        {isolate(product.brand)} ·{' '}
        {isolate(language === 'en' ? (product.categoryEn ?? product.category) : product.category)}
      </Copy>
      {reason && (
        <View style={styles.row}>
          <InfoBadge icon="catalog" label={t(recommendationReasons[reason])} />
        </View>
      )}
      {offer && (
        <>
          <View style={{ marginTop: 'auto', gap: 4 }}>
            <View style={styles.rule} />
            <Text style={[styles.sectionHeading, { color: colors.good }]}>{isolate(amount(offer.unitPriceMinor))}</Text>
            <Copy strong>{t('perPack', { unit: unit(offer.saleUnit) })}</Copy>
            <Copy muted>{t('minimumOrderPacks', { count: number(offer.minimumPacks) })}</Copy>
          </View>
          <Copy muted>
            {t('catalogPack', { count: number(offer.unitsPerPack) })} ·{' '}
            {t(offer.taxIncluded ? 'taxIncluded' : 'beforeTax')}
          </Copy>
        </>
      )}
      <Button icon="next" label={t('seeProduct')} light onPress={select} />
    </View>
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
      <Heading section title={t(productId ? 'productIdeas' : 'catalogChoices')} />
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
