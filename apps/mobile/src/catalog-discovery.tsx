import { expectData, type CatalogSearchProduct } from '@moradk/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState, type ComponentRef, type RefObject } from 'react';
import { Image, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AppIcon, type IconName } from './icons';
import { isolate, useLocale } from './locale';
import { Heading, Result } from './screens';
import { session } from './session';
import { Glass, useTheme } from './theme';
import { InfoBadge } from './ui';

export const recommendationReasons = {
  featured: 'catalogFeatured',
  reorder: 'catalogReorder',
  similar: 'catalogSimilar',
  complementary: 'catalogComplementary',
} as const;

export function CatalogSearchBar({
  inputRef,
  value,
  onChangeText,
  onSearch,
  onClear,
  onFilter,
  filterCount = 0,
}: {
  inputRef?: RefObject<ComponentRef<typeof TextInput> | null>;
  value: string;
  onChangeText: (value: string) => void;
  onSearch: () => void;
  onClear?: () => void;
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
        ref={inputRef}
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
      {value.length > 0 && onClear && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('clearSearch')}
          onPress={onClear}
          style={layout.searchIconBtn}
        >
          <AppIcon name="cancel" size={16} color={colors.muted} />
        </Pressable>
      )}
      {onFilter && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('searchFilters')}
          onPress={() => {
            Keyboard.dismiss();
            onFilter();
          }}
          style={({ pressed }) => [
            layout.filterCircle,
            { backgroundColor: filterCount > 0 ? colors.primary : colors.selected },
            pressed && { opacity: 0.85 },
          ]}
        >
          <AppIcon name="filter" size={16} color={filterCount > 0 ? colors.onPrimary : colors.primary} />
          {filterCount > 0 && (
            <Text style={[styles.strong, { fontSize: 11, color: colors.onPrimary }]}>{number(filterCount)}</Text>
          )}
        </Pressable>
      )}
    </Glass>
  );
}

export function QuickActionsStrip({
  onDepartments,
  onVoice,
  onCart,
  onOrders,
  onOffers,
}: {
  onDepartments: () => void;
  onVoice: () => void;
  onCart?: () => void;
  onOrders?: () => void;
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
    ...(onOrders
      ? [
          {
            key: 'orders',
            icon: 'orders' as IconName,
            label: t('quickOrders'),
            bg: colors.errorSurface,
            fg: colors.error,
            onPress: onOrders,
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
            <AppIcon name={item.icon} size={22} color={item.fg} />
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

export function WholesaleBanner({ addressLabel, onBrowse }: { addressLabel?: string; onBrowse?: () => void }) {
  const { t, direction } = useLocale();
  const { colors, styles } = useTheme();
  const [slide, setSlide] = useState(0);
  const slides: { icon: IconName; title: string }[] = [
    { icon: 'offer', title: t('spotlightTitle') },
    { icon: 'delivery', title: t('liveWholesaleStatus') },
    { icon: 'mic', title: t('voiceSearch') },
  ];
  const current = slides[slide] ?? slides[0];

  return (
    <View style={{ gap: 10 }}>
      <Glass style={[layout.statusStrip, { direction }]}>
        <View style={[layout.statusStart, { direction }]}>
          <View style={[layout.liveDot, { backgroundColor: colors.good }]} />
          <Text numberOfLines={1} style={[styles.strong, { fontSize: 13, flexShrink: 1 }]}>
            {addressLabel ? isolate(addressLabel) + ' · ' + t('liveWholesaleStatus') : t('liveWholesaleStatus')}
          </Text>
        </View>
        {onBrowse && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('spotlightAction')}
            onPress={onBrowse}
            style={[layout.statusCircleBtn, { backgroundColor: colors.selected }]}
          >
            <AppIcon name="next" size={15} color={colors.primary} />
          </Pressable>
        )}
      </Glass>

      <Glass elevated style={layout.spotlightCard}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={current.title}
          onPress={() => setSlide((slide + 1) % slides.length)}
          style={layout.spotlightInner}
        >
          <View style={[layout.spotlightIconBox, { backgroundColor: colors.blueLayer }]}>
            <AppIcon name={current.icon} size={26} color={colors.primary} />
          </View>
          <Text style={[styles.sectionHeading, styles.centerText]}>{current.title}</Text>
        </Pressable>
        {onBrowse && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('spotlightAction')}
            onPress={onBrowse}
            style={({ pressed }) => [
              layout.spotlightCta,
              { backgroundColor: colors.ink },
              pressed && { opacity: 0.88 },
            ]}
          >
            <Text style={[styles.strong, { fontSize: 13, color: colors.background }]}>{t('spotlightAction')}</Text>
          </Pressable>
        )}
        <View style={layout.dotsRow}>
          {slides.map((_, index) => (
            <View
              key={index}
              style={[
                layout.dot,
                {
                  width: index === slide ? 18 : 6,
                  backgroundColor: index === slide ? colors.primary : colors.border,
                },
              ]}
            />
          ))}
        </View>
      </Glass>
    </View>
  );
}

function categoryIcon(name: string, nameEn: string | null): { icon: IconName; tone: 'blue' | 'mint' | 'amber' } {
  const hay = `${name} ${nameEn ?? ''}`.toLowerCase();
  if (/مشروب|قهو|شاي|عصير|drink|beverage|coffee|tea/.test(hay)) return { icon: 'coffee', tone: 'amber' };
  if (/زيت|زيوت|سمن|oil|ghee/.test(hay)) return { icon: 'droplets', tone: 'mint' };
  if (/أرز|ارز|حبوب|مكرون|دقيق|سكر|rice|grain|pasta|flour|sugar/.test(hay)) return { icon: 'wheat', tone: 'blue' };
  if (/لبن|ألبان|البان|جبن|milk|dairy|cheese/.test(hay)) return { icon: 'milk', tone: 'blue' };
  if (/منظف|صابون|غسيل|clean|detergent|soap/.test(hay)) return { icon: 'sparkles', tone: 'mint' };
  if (/حلو|بسكويت|تسالي|snack|sweet|biscuit|cookie/.test(hay)) return { icon: 'cookie', tone: 'amber' };
  return { icon: 'pack', tone: 'blue' };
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
      {categories.map((category) => {
        const visual = categoryIcon(category.name, category.nameEn);
        const bg =
          visual.tone === 'mint'
            ? colors.mintLayer
            : visual.tone === 'amber'
              ? colors.warningSurface
              : colors.blueLayer;
        const fg = visual.tone === 'mint' ? colors.good : visual.tone === 'amber' ? colors.warning : colors.primary;
        return (
          <Pressable
            key={category.id}
            accessibilityRole="button"
            onPress={() => onSelect(category.id)}
            style={({ pressed }) => [{ flexBasis: '31%', flexGrow: 1, minWidth: 96 }, pressed && { opacity: 0.86 }]}
          >
            <Glass style={layout.deptTile3Col}>
              <View style={[layout.deptIcon, { backgroundColor: bg }]}>
                <AppIcon name={visual.icon} size={22} color={fg} />
              </View>
              <Text
                numberOfLines={2}
                style={[styles.strong, styles.centerText, { fontSize: 12, lineHeight: 20, minHeight: 20 }]}
              >
                {language === 'en' ? (category.nameEn ?? category.name) : category.name}
              </Text>
            </Glass>
          </Pressable>
        );
      })}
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
  const title = language === 'en' ? (product.nameEn ?? product.name) : product.name;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={select}
      style={({ pressed }) => [pressed && { opacity: 0.92 }]}
    >
      <Glass style={[layout.productCard, { direction }]}>
        <View style={[layout.cardRow, { direction }]}>
          <ProductArtwork image={product.image} packLabel={packUnit} />
          <View style={layout.cardInfo}>
            <Text numberOfLines={2} style={[styles.strong, { fontSize: 15, lineHeight: 22 }]}>
              {title}
            </Text>
            <View style={[styles.row, { gap: 5, flexWrap: 'nowrap' }]}>
              <AppIcon name="store" size={13} color={colors.muted} />
              <Text numberOfLines={1} style={[styles.text, styles.muted, { fontSize: 12, flexShrink: 1 }]}>
                {isolate(product.brand)}
              </Text>
              {offer && (
                <View style={[layout.metaPill, { backgroundColor: colors.mintLayer }]}>
                  <Text style={[styles.strong, { fontSize: 11, color: colors.good }]}>
                    {number(offer.unitsPerPack)} × {unit(offer.saleUnit)}
                  </Text>
                </View>
              )}
            </View>
            {reason && <InfoBadge icon="offer" tone="good" label={t(recommendationReasons[reason])} />}
          </View>

          <View style={layout.cardActionCol}>
            {offer ? (
              <Text style={[styles.strong, { color: colors.ink, fontSize: 15, fontVariant: ['tabular-nums'] }]}>
                {isolate(amount(offer.unitPriceMinor))}
              </Text>
            ) : (
              <View style={[layout.offerIconChip, { backgroundColor: colors.selected }]}>
                <AppIcon name="store" size={14} color={colors.primary} />
              </View>
            )}
            <View style={[layout.addCircleBtn, { backgroundColor: colors.primary }]}>
              <AppIcon name="plus" size={18} color={colors.onPrimary} />
            </View>
          </View>
        </View>
      </Glass>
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
  filterCircle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: 36,
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  quickStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 24,
    gap: 4,
  },
  quickTile: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
  },
  quickIconBox: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
  },
  statusStart: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusCircleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spotlightCard: {
    padding: 18,
    borderRadius: 26,
    alignItems: 'center',
    gap: 12,
  },
  spotlightInner: {
    alignItems: 'center',
    gap: 8,
    width: '100%',
  },
  spotlightIconBox: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spotlightCta: {
    width: '100%',
    minHeight: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  dot: {
    height: 6,
    borderRadius: 999,
  },
  deptGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  deptTile3Col: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 20,
    gap: 8,
    minHeight: 112,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardActionCol: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  offerIconChip: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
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
