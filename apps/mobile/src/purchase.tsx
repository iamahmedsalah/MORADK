import {
  ApiError,
  expectData,
  type BasketComparison,
  type CatalogSearchProduct,
  type BasketRecommendation,
  type Offer,
  type Order,
  type Quote,
} from '@moradk/api-client';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Modal, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader, useCartBadgeCount } from './app-header';
import { BasketRecommendations } from './basket-recommendations';
import { basketStrategyKey } from './basket-snapshot';
import { Addresses, useAddresses } from './business';
import {
  CatalogSearchBar,
  CatalogTile,
  CategoryChips,
  DepartmentTiles,
  ProductArtwork,
  ProductCollections,
  WholesaleBanner,
} from './catalog-discovery';
import { checkoutQuoteError, orderConfirmationUncertain } from './checkout-quote';
import { CheckoutReview } from './checkout-review';
import { DeliveredTotal, DetailRow, MoneyRow } from './commerce-ui';
import { AppIcon } from './icons';
import { isolate, useLocale } from './locale';
import { MotionCard } from './motion';
import { OfferSheet } from './offer-sheet';
import { PackField } from './pack-field';
import { packSteps } from './pack-steps';
import { Heading, OrderBadge, Result, ScreenScroll, StateCard } from './screens';
import { session } from './session';
import { useTheme } from './theme';
import {
  Button,
  Copy,
  Field,
  InfoBadge,
  Loading,
  Problem,
  StickyBar,
  TextAction,
  westernDigits,
  wholeNumber,
} from './ui';
import { VoiceReview, type VoiceSuggestion } from './voice-review';

const { api } = session;
const checkoutConfirmationKey = ['checkout-confirmation'] as const;

export function Pages({
  offset,
  next,
  change,
}: {
  offset: number;
  next?: number | null;
  change: (value: number) => void;
}) {
  const { t } = useLocale();
  const { styles } = useTheme();
  if (!offset && next == null) return null;
  return (
    <View style={styles.row}>
      <Button
        icon="back"
        label={t('previous')}
        light
        disabled={!offset}
        onPress={() => change(Math.max(0, offset - 25))}
      />
      <Button icon="next" label={t('next')} light disabled={next == null} onPress={() => change(next ?? 0)} />
    </View>
  );
}

export function Catalog({
  departments,
  initialVoice = false,
  onDepartments,
  onCart,
  registerBack,
}: {
  departments: boolean;
  initialVoice?: boolean;
  onDepartments: () => void;
  onCart?: () => void;
  registerBack: (action: () => void) => () => void;
}) {
  const { t, language, number, unit } = useLocale();
  const { styles } = useTheme();
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [suggest, setSuggest] = useState('');
  const [page, setPage] = useState<{ addressId?: string; offset: number }>({ offset: 0 });
  const [product, setProduct] = useState<CatalogSearchProduct>();
  const [voice, setVoice] = useState(initialVoice);
  const [categoryId, setCategory] = useState<string>();
  const [brandId, setBrand] = useState<string>();
  const [saleUnit, setSaleUnit] = useState<string>();
  const [brandDraft, setBrandDraft] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [addressBook, setAddressBook] = useState(false);
  const addresses = useAddresses();
  const cartCount = useCartBadgeCount();
  const savedAddress = addresses.data?.find((address) => address.isDefault) ?? addresses.data?.[0];
  const addressId = savedAddress?.id;
  const addressChanged = page.addressId !== addressId;
  if (addressChanged) {
    setPage({ addressId, offset: 0 });
    if (!addressId && availableOnly) setAvailableOnly(false);
  }
  const offset = addressChanged ? 0 : page.offset;
  const inArea = !!addressId && availableOnly;
  const filterCount = [categoryId, brandId, saleUnit, inArea].filter(Boolean).length;
  const narrow = !!search || filterCount > 0;
  const showProducts = narrow || (!departments && !addresses.isPending);
  const browsing = !product && !voice && !addressBook;
  const showSuggestions = browsing && suggest.length >= 2 && suggest !== search && suggest === draft.trim();

  useEffect(() => {
    if (!product && !voice) return;
    return registerBack(product ? () => setProduct(undefined) : () => setVoice(false));
  }, [registerBack, product, voice]);

  useEffect(() => {
    const timer = setTimeout(() => setSuggest(draft.trim()), 250);
    return () => clearTimeout(timer);
  }, [draft]);

  const facets = useQuery({
    queryKey: ['catalog-facets'],
    staleTime: 60000,
    queryFn: async ({ signal }) => expectData(await api.GET('/catalog/search/suggestions', { signal })),
  });
  const suggestions = useQuery({
    queryKey: ['catalog-suggestions', suggest, addressId],
    enabled: showSuggestions,
    queryFn: async ({ signal }) =>
      expectData(
        await api.GET('/catalog/search/suggestions', { signal, params: { query: { search: suggest, addressId } } }),
      ),
  });
  const catalog = useQuery({
    queryKey: ['catalog-search', search, offset, categoryId, brandId, saleUnit, inArea, addressId],
    enabled: browsing && showProducts,
    queryFn: async ({ signal }) =>
      expectData(
        await api.GET('/catalog/search', {
          signal,
          params: {
            query: {
              search: search || undefined,
              offset,
              categoryId,
              brandId,
              saleUnit,
              addressId,
              availableOnly: inArea ? 'true' : undefined,
            },
          },
        }),
      ),
  });

  function setOffset(value: number) {
    setPage({ addressId, offset: value });
  }
  function submit() {
    setOffset(0);
    setSearch(draft.trim());
  }
  function chooseCategory(id?: string) {
    setCategory(id === categoryId ? undefined : id);
    setOffset(0);
  }
  function clearFilters() {
    setCategory(undefined);
    setBrand(undefined);
    setSaleUnit(undefined);
    setAvailableOnly(false);
    setBrandDraft('');
    setOffset(0);
  }
  function clearSearch() {
    setSearch('');
    setDraft('');
    setOffset(0);
  }
  function openAddresses() {
    Keyboard.dismiss();
    setAddressBook(true);
  }
  function openProduct(item: CatalogSearchProduct) {
    Keyboard.dismiss();
    setProduct(item);
  }

  if (product)
    return (
      <ScreenScroll key={product.id}>
        <ProductDetail
          item={product}
          addressId={addressId}
          cartCount={cartCount}
          onCart={onCart}
          onProduct={openProduct}
          onBack={() => setProduct(undefined)}
        />
      </ScreenScroll>
    );
  if (voice)
    return (
      <ScreenScroll key="voice">
        <VoiceReview
          onBack={() => setVoice(false)}
          cartCount={cartCount}
          onCart={onCart}
          renderOffers={(id, suggestion) => (
            <Offers key={id} productId={id} addressId={addressId} suggestion={suggestion} />
          )}
        />
      </ScreenScroll>
    );

  const categories = facets.data?.categories ?? [];
  const brandQuery = brandDraft.trim().toLowerCase();
  const brands = facets.data?.brands.filter(
    (item) => item.name.toLowerCase().includes(brandQuery) || item.nameEn?.toLowerCase().includes(brandQuery),
  );
  const filterLabel = filterCount ? t('activeSearchFilters', { count: number(filterCount) }) : t('searchFilters');
  return (
    <ScreenScroll key="browse">
      <AppHeader mode="brand" addressLabel={savedAddress?.label} onAddressPress={openAddresses} />
      <CatalogSearchBar value={draft} onChangeText={setDraft} onSearch={submit} onVoice={() => setVoice(true)} />
      {!departments && categories.length > 0 && (
        <CategoryChips categories={categories} selectedId={categoryId} onSelect={chooseCategory} />
      )}
      {!narrow && !departments && !filtersOpen && <WholesaleBanner addressLabel={savedAddress?.label} />}
      {showSuggestions && (
        <Result result={suggestions} cached={!!suggestions.data}>
          {!!suggestions.data?.suggestions.length && (
            <View style={styles.card}>
              <Copy strong>{t('searchSuggestions')}</Copy>
              {suggestions.data.suggestions.map((item) => (
                <TextAction
                  key={item.id}
                  icon="search"
                  label={language === 'en' ? (item.nameEn ?? item.name) : item.name}
                  onPress={() => openProduct(item)}
                />
              ))}
            </View>
          )}
        </Result>
      )}
      <View style={styles.spread}>
        {narrow ? (
          <View style={styles.headerTitle}>
            <Copy strong>{search ? isolate(search) : t('searchResults')}</Copy>
          </View>
        ) : (
          <View style={styles.headerTitle}>
            <Heading section title={t(departments ? 'departments' : 'catalogProducts')} />
          </View>
        )}
        <Button
          icon={filtersOpen ? 'collapse' : 'sliders'}
          light
          expanded={filtersOpen}
          label={filterLabel}
          onPress={() => setFiltersOpen(!filtersOpen)}
        />
      </View>
      {filtersOpen && (
        <View style={styles.card}>
          {filterCount > 0 && <TextAction icon="cancel" label={t('clearSearchFilters')} onPress={clearFilters} />}
          <Result result={facets} cached={!!facets.data}>
            <View style={styles.row}>
              <Button label={t('allCategories')} selected={!categoryId} light onPress={() => chooseCategory()} />
              {categories.map(({ id, name, nameEn }) => (
                <Button
                  key={id}
                  label={language === 'en' ? (nameEn ?? name) : name}
                  selected={categoryId === id}
                  light
                  onPress={() => chooseCategory(id)}
                />
              ))}
            </View>
          </Result>
          {addressId ? (
            <Button
              icon="map"
              label={t('catalogInArea')}
              light
              selected={inArea}
              onPress={() => {
                setAvailableOnly(!inArea);
                setOffset(0);
              }}
            />
          ) : (
            <TextAction icon="map" label={t('pickAddress')} onPress={openAddresses} />
          )}
          <View style={styles.row}>
            <Button
              label={t('anySaleUnit')}
              light
              selected={!saleUnit}
              onPress={() => {
                setSaleUnit(undefined);
                setOffset(0);
              }}
            />
            {['carton', 'bag', 'bundle', 'box', 'bottle', 'piece'].map((code) => (
              <Button
                key={code}
                label={unit(code)}
                selected={saleUnit === code}
                light
                onPress={() => {
                  setSaleUnit(code === saleUnit ? undefined : code);
                  setOffset(0);
                }}
              />
            ))}
          </View>
          <Field label={t('searchBrands')} value={brandDraft} onChangeText={setBrandDraft} maxLength={80} />
          <View style={styles.row}>
            <Button
              label={t('allBrands')}
              light
              selected={!brandId}
              onPress={() => {
                setBrand(undefined);
                setOffset(0);
              }}
            />
            {brands?.slice(0, 25).map(({ id, name, nameEn }) => (
              <Button
                key={id}
                label={language === 'en' ? (nameEn ?? name) : name}
                selected={brandId === id}
                light
                onPress={() => {
                  setBrand(id === brandId ? undefined : id);
                  setOffset(0);
                }}
              />
            ))}
          </View>
        </View>
      )}
      {departments && !narrow && !filtersOpen && (
        <Result result={facets} cached={!!facets.data}>
          {facets.data && categories.length === 0 && <Copy muted>{t('noDepartments')}</Copy>}
          {categories.length > 0 && <DepartmentTiles categories={categories} onSelect={chooseCategory} />}
        </Result>
      )}
      {!narrow && !departments && addressId && <ProductCollections addressId={addressId} onProduct={openProduct} />}
      {showProducts && (
        <Result result={catalog} cached={!!catalog.data}>
          {catalog.data?.items.length === 0 && (
            <StateCard icon="search" title={t('noProducts')}>
              {filterCount > 0 && <TextAction label={t('clearSearchFilters')} onPress={clearFilters} />}
              {!!search && <TextAction label={t('clearSearch')} onPress={clearSearch} />}
            </StateCard>
          )}
          <View style={styles.productGrid}>
            {catalog.data?.items.map((item) => (
              <CatalogTile key={item.id} product={item} select={() => openProduct(item)} />
            ))}
          </View>
          <Pages offset={offset} next={catalog.data?.nextOffset} change={setOffset} />
        </Result>
      )}
      {!narrow && !departments && categories.length > 0 && (
        <TextAction label={t('browseDepartments')} icon="next" onPress={onDepartments} />
      )}
      {addressBook && (
        <Modal visible onRequestClose={() => setAddressBook(false)}>
          <SafeAreaView style={styles.screen}>
            <ScreenScroll>
              <Addresses onBack={() => setAddressBook(false)} />
            </ScreenScroll>
          </SafeAreaView>
        </Modal>
      )}
    </ScreenScroll>
  );
}

function ProductDetail({
  item,
  addressId,
  cartCount,
  onCart,
  onProduct,
  onBack,
}: {
  item: CatalogSearchProduct;
  addressId?: string;
  cartCount?: number;
  onCart?: () => void;
  onProduct: (item: CatalogSearchProduct) => void;
  onBack: () => void;
}) {
  const { id } = item;
  const { t, language, number, unit } = useLocale();
  const { styles } = useTheme();
  const product = useQuery({
    queryKey: ['product', id],
    queryFn: async ({ signal }) =>
      expectData(await api.GET('/catalog/products/{id}', { signal, params: { path: { id } } })),
  });
  const packSummary = item.offer
    ? `${t('catalogPack', { count: number(item.offer.unitsPerPack) })} · ${unit(item.offer.saleUnit)}`
    : undefined;
  return (
    <>
      <AppHeader
        mode="subpage"
        title={t('productDetails')}
        onBack={onBack}
        cartCount={cartCount}
        onCartPress={onCart}
      />
      <Result result={product}>
        {product.data && (
          <>
            <View style={styles.card}>
              <ProductArtwork large image={item.image} packLabel={packSummary} />
              <Heading
                section
                title={isolate(language === 'en' ? (item.nameEn ?? product.data.name) : product.data.name)}
                subtitle={
                  isolate(product.data.brand) +
                  ' · ' +
                  isolate(language === 'en' ? (item.categoryEn ?? product.data.category) : product.data.category)
                }
              />
              {item.offer && (
                <View style={styles.row}>
                  <InfoBadge
                    icon="pack"
                    tone="good"
                    label={t('minimumOrderPacks', { count: number(item.offer.minimumPacks) })}
                  />
                  <InfoBadge icon="cash" tone="warning" label={t('cashOnDelivery')} />
                </View>
              )}
            </View>
            <Heading section title={t('supplierOffersTitle')} />
            <Offers productId={id} addressId={addressId} />
            {addressId && <ProductCollections addressId={addressId} productId={id} onProduct={onProduct} />}
          </>
        )}
      </Result>
    </>
  );
}

function CompareItem({ variantId }: { variantId: string }) {
  const { t, amount, date, dayCount, number, unit } = useLocale();
  const { styles } = useTheme();
  const addresses = useAddresses();
  const [chosen, setChosen] = useState<string>();
  const [quantity, setQuantity] = useState('');
  const [request, setRequest] = useState<{ addressId: string; baseUnits: number }>();
  const addressId = chosen ?? (addresses.data?.find((item) => item.isDefault) ?? addresses.data?.[0])?.id;
  const count = wholeNumber(quantity, 100000000, 1);
  const [now, setNow] = useState(Date.now);
  const result = useQuery({
    queryKey: ['compare-item', variantId, request],
    enabled: !!request,
    queryFn: async ({ signal }) => {
      if (!request) throw new Error('Missing comparison selection');
      return expectData(await api.POST('/recommendations/compare', { signal, body: { variantId, ...request } }));
    },
  });
  useEffect(() => {
    const expiries = result.data?.options.map((item) => Date.parse(item.expiresAt)).filter((expiry) => expiry > now);
    if (!expiries?.length) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(1, Math.min(...expiries) - Date.now()));
    return () => clearTimeout(timer);
  }, [now, result.data]);
  const options = result.data?.options.filter((item) => Date.parse(item.expiresAt) > now);
  return (
    <View style={styles.card}>
      <Heading title={t('compareItem')} />
      <Result result={addresses}>
        {(addresses.data ?? []).map((item) => (
          <Button
            key={item.id}
            light
            icon="map"
            selected={item.id === addressId}
            label={item.label}
            onPress={() => {
              setChosen(item.id);
              setRequest(undefined);
            }}
          />
        ))}
        {addresses.data?.length === 0 && <Copy muted>{t('addAddressFirst')}</Copy>}
      </Result>
      <Field
        label={t('compareQuantity')}
        ltr
        keyboardType="number-pad"
        maxLength={9}
        value={quantity}
        onChangeText={(value) => {
          setQuantity(value);
          setRequest(undefined);
        }}
      />
      <Button
        icon="compare"
        label={t('compareItem')}
        disabled={!addressId || count === undefined}
        busy={result.isFetching}
        onPress={() => {
          if (!addressId || count === undefined) return;
          setNow(Date.now());
          if (request?.addressId === addressId && request.baseUnits === count) void result.refetch();
          else setRequest({ addressId, baseUnits: count });
        }}
      />
      {request && (
        <Result result={result}>
          {options?.length === 0 && (
            <Copy muted>{t(result.data?.options.length ? 'expiredComparison' : 'noComparableOffers')}</Copy>
          )}
          {options?.map((item) => (
            <View key={item.offerId} style={styles.card}>
              <Copy strong>{item.supplierName}</Copy>
              <Copy>
                {number(item.packs)} · {unit(item.saleUnit, item.packs)}
              </Copy>
              <Copy strong>{t('payableTotal', { amount: amount(item.totals.totalMinor) })}</Copy>
              <Copy>
                {t('delivery', { amount: amount(item.totals.shippingMinor), days: dayCount(item.deliveryDays) })}
              </Copy>
              <Copy muted>{t('expires', { date: date(item.expiresAt) })}</Copy>
              <OfferCard offerId={item.offerId} packs={item.packs} />
            </View>
          ))}
        </Result>
      )}
    </View>
  );
}

function Offers({
  productId,
  addressId,
  suggestion,
}: {
  productId: string;
  addressId?: string;
  suggestion?: VoiceSuggestion;
}) {
  const { t } = useLocale();
  const { styles } = useTheme();
  const [offset, setOffset] = useState(0);
  const [variantId, setVariantId] = useState<string>();
  const offers = useQuery({
    queryKey: ['offers', productId, addressId, offset],
    queryFn: async ({ signal }) =>
      expectData(
        await api.GET('/catalog/products/{id}/offers', {
          signal,
          params: { path: { id: productId }, query: { offset, addressId } },
        }),
      ),
  });
  const variants = new Map(offers.data?.items.map((item) => [item.variantId, item.variantName]));
  return (
    <Result result={offers} cached={!!offers.data}>
      {offers.data?.items.length === 0 && <Copy muted>{t('noOffers')}</Copy>}
      {variants.size > 0 && (
        <View style={styles.card}>
          <Copy strong>{t('pickVariant')}</Copy>
          <View style={styles.row}>
            {Array.from(variants, ([id, name]) => (
              <Button
                key={id}
                light
                label={name}
                selected={variantId === id}
                onPress={() => setVariantId(variantId === id ? undefined : id)}
              />
            ))}
          </View>
        </View>
      )}
      {variantId && !suggestion && <CompareItem key={variantId} variantId={variantId} />}
      {offers.data?.items
        .filter((item) => !variantId || item.variantId === variantId)
        .map((item) => (
          <OfferCard key={item.id} offer={item} suggestion={suggestion} />
        ))}
      <Pages
        offset={offset}
        next={offers.data?.nextOffset}
        change={(value) => {
          setVariantId(undefined);
          setOffset(value);
        }}
      />
    </Result>
  );
}

function OfferCard(props: { offer: Offer; suggestion?: VoiceSuggestion } | { offerId: string; packs: number }) {
  const { t, number, amount, unit } = useLocale();
  const { styles, colors } = useTheme();
  const client = useQueryClient();
  const offer = 'offer' in props ? props.offer : undefined;
  const offerId = 'offerId' in props ? props.offerId : props.offer.id;
  const suggestion = 'suggestion' in props ? props.suggestion : undefined;
  const [packs, setPacks] = useState(() => {
    if ('packs' in props) return String(props.packs);
    if (!suggestion) return String(props.offer.minimumPacks);
    return suggestion.unit === props.offer.saleUnit && suggestion.quantity !== null ? String(suggestion.quantity) : '';
  });
  const [problem, setProblem] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const pending = useRef(false);
  const active = useRef(true);
  const quantity = Number(westernDigits(packs));
  const sortedTiers = offer ? [...offer.tiers].sort((a, b) => a.fromPacks - b.fromPacks) : [];
  const selectedTier = offer && [...sortedTiers].reverse().find((tier) => quantity >= tier.fromPacks);
  const baseTierPrice = sortedTiers[0]?.unitPriceMinor;
  const saleUnit = unit(offer?.saleUnit ?? '');
  const invalidPacks = !!offer && !packSteps(quantity, offer.minimumPacks, offer.incrementPacks).valid;
  const lineTotalMinor =
    selectedTier && !invalidPacks && quantity > 0 ? selectedTier.unitPriceMinor * quantity : undefined;

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  async function add(replaceSupplier = false) {
    if (!active.current || pending.current || invalidPacks) return;
    pending.current = true;
    setBusy(true);
    setProblem(undefined);
    setAdded(false);
    try {
      const cart = expectData(
        await api.PUT('/cart/lines/{offerId}', {
          params: { path: { offerId } },
          body: { packs: quantity, replaceSupplier },
        }),
      );
      client.setQueryData<typeof cart>(['cart'], (current) =>
        current && current.revision > cart.revision ? current : cart,
      );
      if (active.current) setAdded(true);
    } catch (error) {
      if (!active.current) return;
      if (error instanceof ApiError && error.code === 'DIFFERENT_SUPPLIER' && !replaceSupplier) {
        Alert.alert(t('changeSupplier'), t('changeExplanation'), [
          { text: t('keepCart'), style: 'cancel' },
          { text: t('replaceCart'), onPress: () => void add(true) },
        ]);
      } else setProblem(error);
    } finally {
      pending.current = false;
      if (active.current) setBusy(false);
    }
  }
  return (
    <View style={styles.card}>
      {offer && (
        <>
          <View style={styles.spread}>
            <View style={{ flexShrink: 1 }}>
              <DetailRow
                icon="store"
                title={isolate(offer.supplierName)}
                subtitle={t('packSize', {
                  variant: offer.variantName,
                  count: number(offer.unitsPerPack),
                  unit: saleUnit,
                })}
              />
            </View>
            <InfoBadge
              icon={offer.available ? 'check' : 'warning'}
              tone={offer.available ? 'good' : 'warning'}
              label={t(offer.available ? 'availableToOrder' : 'unavailable')}
            />
          </View>
          <Copy muted>
            {t('packMinimum', { minimum: number(offer.minimumPacks), increment: number(offer.incrementPacks) })}
          </Copy>
          {sortedTiers.length > 0 && (
            <View style={{ gap: 8 }}>
              <Copy strong>{t('tierPricingHeading')}</Copy>
              {sortedTiers.map((tier, index) => {
                const next = sortedTiers[index + 1];
                const isActive = selectedTier?.fromPacks === tier.fromPacks && !invalidPacks;
                const savings = baseTierPrice ? baseTierPrice - tier.unitPriceMinor : 0;
                const isBest = index === sortedTiers.length - 1 && sortedTiers.length > 1;
                const rangeLabel = next
                  ? t('tierRangeBetween', {
                      from: number(tier.fromPacks),
                      to: number(next.fromPacks - 1),
                      unit: unit(offer.saleUnit, next.fromPacks - 1),
                    })
                  : t('tierRangeFrom', {
                      from: number(tier.fromPacks),
                      unit: unit(offer.saleUnit, tier.fromPacks),
                    });
                return (
                  <Pressable
                    key={tier.fromPacks}
                    accessibilityRole="button"
                    onPress={() => {
                      setPacks(String(tier.fromPacks));
                      setAdded(false);
                    }}
                    style={[
                      styles.inset,
                      styles.spread,
                      isActive && { backgroundColor: colors.selected, borderColor: colors.primary, borderWidth: 1.5 },
                    ]}
                  >
                    <View style={{ flexShrink: 1 }}>
                      <Copy strong>{rangeLabel}</Copy>
                      {isActive ? (
                        <Text style={[styles.strong, { fontSize: 12, color: colors.primary }]}>
                          {t('tierCurrentTag')}
                        </Text>
                      ) : isBest && savings > 0 ? (
                        <Text style={[styles.strong, { fontSize: 12, color: colors.good }]}>{t('tierBestTag')}</Text>
                      ) : savings > 0 ? (
                        <Text style={[styles.strong, { fontSize: 12, color: colors.good }]}>
                          {t('tierSaveTag', { amount: amount(savings) })}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={[styles.strong, { color: isActive ? colors.primary : colors.ink }]}>
                      {t('tierPrice', {
                        amount: amount(tier.unitPriceMinor),
                        unit: saleUnit,
                        tax: t(offer.taxIncluded ? 'taxIncluded' : 'beforeTax'),
                      })}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
          <PackField
            unit={saleUnit}
            value={packs}
            minimum={offer.minimumPacks}
            increment={offer.incrementPacks}
            busy={busy}
            change={(value) => {
              setPacks(value);
              setAdded(false);
            }}
          />
          {!!packs && invalidPacks && <InfoBadge icon="warning" tone="warning" label={t('voicePackInvalid')} />}
        </>
      )}
      {problem !== undefined && <Problem error={problem} />}
      {added && <InfoBadge icon="check" tone="good" label={t('quantitySaved')} />}
      <Button
        icon="cart"
        busy={busy}
        label={
          lineTotalMinor !== undefined
            ? t('addWithTotal', { amount: amount(lineTotalMinor) })
            : t(suggestion ? 'voiceAddToCart' : offer ? 'saveQuantity' : 'chooseOffer')
        }
        disabled={
          busy || invalidPacks || offer?.available === false || !/^\d+$/.test(westernDigits(packs)) || quantity < 1
        }
        onPress={() => void add()}
      />
    </View>
  );
}

export function Cart({
  comparing,
  onOrder,
  onAddresses,
  onCart,
  onCompare,
  onBrowse,
  onVoice,
}: {
  comparing: boolean;
  onOrder: (order: Order) => void;
  onAddresses: () => void;
  onCart: () => void;
  onCompare: () => void;
  onBrowse?: () => void;
  onVoice?: () => void;
}) {
  const { t, direction, number, amount, date, dayCount, unit } = useLocale();
  const { styles, colors } = useTheme();
  const client = useQueryClient();
  const cart = useQuery({
    queryKey: ['cart'],
    queryFn: async ({ signal }) => expectData(await api.GET('/cart', { signal })),
  });
  const addresses = useAddresses();
  const [address, setAddress] = useState<string>();
  const [addressPickerOpen, setAddressPickerOpen] = useState(false);
  const [edits, setEdits] = useState<Record<string, { original: number; draft: string }>>({});
  const dirty = cart.data?.lines.some(
    (line) =>
      edits[line.offerId]?.original === line.packs && wholeNumber(edits[line.offerId].draft, 10000, 1) !== line.packs,
  );
  const [draftQuote, setDraftQuote] = useState<Quote>();
  const pendingConfirmation = useQuery<Quote | null>({
    queryKey: checkoutConfirmationKey,
    queryFn: skipToken,
    gcTime: Infinity,
  }).data;
  const quote = pendingConfirmation ?? draftQuote;
  const [comparison, setComparison] = useState<BasketComparison>();
  const [expiredComparison, setExpiredComparison] = useState<BasketComparison>();
  const [problem, setProblem] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const pending = useRef(false);
  const addressId =
    addresses.data?.find((item) => item.id === address)?.id ??
    (addresses.data?.find((item) => item.isDefault) ?? addresses.data?.[0])?.id;
  const basket =
    comparison && comparison.addressId === addressId && comparison.cartRevision === cart.data?.revision
      ? comparison
      : undefined;
  const comparisonExpired = basket !== undefined && basket === expiredComparison;
  const preference =
    quote &&
    client.getQueryData<BasketRecommendation>(basketStrategyKey(quote.snapshot.address.id, quote.cartRevision));

  useEffect(() => {
    if (!basket?.options.length) return;
    const deadline = Math.min(...basket.options.map(({ expiresAt }) => Date.parse(expiresAt)));
    const timer = setTimeout(() => setExpiredComparison(basket), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [basket]);

  async function refreshCart() {
    if (pending.current) return;
    pending.current = true;
    setRefreshing(true);
    try {
      await Promise.all([cart.refetch({ cancelRefetch: false }), addresses.refetch({ cancelRefetch: false })]);
    } finally {
      pending.current = false;
      setRefreshing(false);
    }
  }

  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setProblem(undefined);
    try {
      await action();
    } catch (error) {
      if (
        error instanceof ApiError &&
        [
          'QUOTE_CHANGED',
          'QUOTE_EXPIRED',
          'QUOTE_NOT_FOUND',
          'QUOTE_ALREADY_USED',
          'AVAILABILITY_STALE',
          'OFFER_CHANGED',
          'CART_EMPTY',
        ].includes(error.code)
      ) {
        setDraftQuote(undefined);
        void cart.refetch();
      }
      setProblem(error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function createQuote() {
    if (!addressId) return;
    void run(async () => {
      setDraftQuote(expectData(await api.POST('/checkout/quotes', { body: { addressId } })));
    });
  }

  function confirmQuote(currentQuote: Quote) {
    void run(async () => {
      const previous = client.getQueryData<Quote | null>(checkoutConfirmationKey);
      if (previous && previous.id !== currentQuote.id) return;
      if (!previous) {
        const currentCart = client.getQueryData<{ revision: number }>(['cart']);
        const issue = checkoutQuoteError(currentQuote, addressId, currentCart?.revision, Date.now());
        if (issue) throw new ApiError(issue);
      }
      client.setQueryData(checkoutConfirmationKey, currentQuote);
      let order: Order;
      try {
        order = expectData(
          await api.POST('/orders', {
            params: { header: { 'idempotency-key': 'order:' + currentQuote.id } },
            body: { quoteId: currentQuote.id },
          }),
        );
      } catch (error) {
        if (client.getQueryData<Quote | null>(checkoutConfirmationKey)?.id !== currentQuote.id) return;
        if (error instanceof ApiError && !orderConfirmationUncertain(error.status)) {
          client.setQueryData(checkoutConfirmationKey, null);
          if (error.code === 'QUOTE_ALREADY_USED') void client.invalidateQueries({ queryKey: ['orders'] });
        }
        throw error;
      }
      if (client.getQueryData<Quote | null>(checkoutConfirmationKey)?.id !== currentQuote.id) return;
      setDraftQuote(undefined);
      client.setQueryData(checkoutConfirmationKey, null);
      void Promise.all([
        client.invalidateQueries({ queryKey: ['cart'] }),
        client.invalidateQueries({ queryKey: ['orders'] }),
      ]);
      onOrder(order);
    });
  }

  function changePacks(offerId: string, packs: number) {
    void run(async () => {
      const updated = expectData(
        await api.PUT('/cart/lines/{offerId}', {
          params: { path: { offerId } },
          body: { packs },
        }),
      );
      await client.cancelQueries({ queryKey: ['cart'], exact: true });
      client.setQueryData<typeof updated>(['cart'], (current) =>
        current && current.revision > updated.revision ? current : updated,
      );
      setEdits((prev) => {
        const next = { ...prev };
        delete next[offerId];
        return next;
      });
      setDraftQuote(undefined);
      setComparison(undefined);
    });
  }

  const activeAddress =
    addresses.data?.find((item) => item.id === addressId) ??
    addresses.data?.find((item) => item.isDefault) ??
    addresses.data?.[0];
  const cartPackCount = cart.data?.lines.reduce((sum, item) => sum + item.packs, 0) ?? 0;

  return (
    <ScreenScroll
      key={quote ? 'checkout' : 'cart'}
      refreshing={refreshing}
      onRefresh={busy ? undefined : () => void refreshCart()}
    >
      {!quote && (
        <>
          <AppHeader
            mode="subpage"
            title={t(comparing ? 'comparisonTab' : 'cart')}
            onBack={comparing ? onCart : undefined}
            cartCount={comparing ? cartPackCount : undefined}
            onCartPress={comparing ? onCart : undefined}
          />
          <Result result={cart} cached={!!cart.data}>
            {!cart.data?.lines.length ? (
              <StateCard title={t('cartEmpty')} text={t('emptyCartSubtitle')} icon="cart" tone="info">
                {onBrowse && <Button icon="catalog" label={t('browseWholesaleOffers')} onPress={onBrowse} />}
                {onVoice && <Button icon="mic" light label={t('startVoiceOrder')} onPress={onVoice} />}
              </StateCard>
            ) : (
              <>
                <View style={styles.card}>
                  <DetailRow
                    icon="store"
                    title={isolate(cart.data.supplierName ?? '')}
                    subtitle={
                      activeAddress
                        ? isolate(activeAddress.label) + ' · ' + isolate(activeAddress.details)
                        : t('addAddressFirst')
                    }
                  />
                  <TextAction
                    icon="map"
                    label={t('changeAddressShort')}
                    disabled={busy}
                    onPress={() => setAddressPickerOpen(!addressPickerOpen)}
                  />
                  {addressPickerOpen && (
                    <View style={{ gap: 8 }}>
                      <View style={styles.rule} />
                      <Result result={addresses} cached={!!addresses.data}>
                        {addresses.data?.length === 0 && <Copy muted>{t('addAddressFirst')}</Copy>}
                        {addresses.data?.map((item) => (
                          <Button
                            key={item.id}
                            icon="map"
                            light
                            selected={addressId === item.id}
                            label={isolate(item.label) + ' · ' + isolate(item.details)}
                            disabled={busy}
                            onPress={() => {
                              setAddress(item.id);
                              setAddressPickerOpen(false);
                              setDraftQuote(undefined);
                              setComparison(undefined);
                            }}
                          />
                        ))}
                      </Result>
                      <TextAction icon="plus" label={t('manageAddresses')} disabled={busy} onPress={onAddresses} />
                    </View>
                  )}
                </View>

                {!dirty && addressId && comparing && (
                  <BasketRecommendations
                    key={addressId + ':' + cart.data.revision}
                    addressId={addressId}
                    revision={cart.data.revision}
                    disabled={busy}
                  />
                )}
                {!comparing &&
                  cart.data.lines.map((line, index) => (
                    <MotionCard key={line.offerId} delay={Math.min(index, 4) * 40}>
                      <View style={styles.card}>
                        <View style={{ direction, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                          <View
                            style={{
                              width: 52,
                              height: 52,
                              borderRadius: 10,
                              backgroundColor: colors.background,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <AppIcon name="pack" size={22} color={colors.muted} />
                          </View>
                          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                            <Copy strong>{isolate(line.productName)}</Copy>
                            <Copy muted>
                              {t('basketLine', {
                                variant: line.variantName,
                                packs: number(line.packs),
                                unit: unit(line.saleUnit, line.packs),
                                count: number(line.unitsPerPack),
                              })}
                            </Copy>
                          </View>
                        </View>
                        <View style={styles.spread}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={t('removeLine')}
                            disabled={busy}
                            onPress={() => changePacks(line.offerId, 0)}
                            style={{
                              direction,
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 4,
                              paddingVertical: 6,
                              paddingHorizontal: 8,
                            }}
                          >
                            <AppIcon name="delete" size={15} color={colors.error} />
                            <Text style={[styles.strong, { fontSize: 13, color: colors.error }]}>
                              {t('removeLine')}
                            </Text>
                          </Pressable>
                          <View
                            style={{
                              direction,
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 8,
                              backgroundColor: colors.background,
                              borderColor: colors.border,
                              borderWidth: 1,
                              borderRadius: 10,
                              padding: 3,
                            }}
                          >
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={t('packLess')}
                              disabled={busy}
                              onPress={() => changePacks(line.offerId, Math.max(0, line.packs - 1))}
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: 8,
                                backgroundColor: colors.solid,
                                borderColor: colors.border,
                                borderWidth: 1,
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <AppIcon
                                name={line.packs <= 1 ? 'delete' : 'minus'}
                                size={15}
                                color={line.packs <= 1 ? colors.error : colors.ink}
                              />
                            </Pressable>
                            <Text style={[styles.strong, { minWidth: 28, textAlign: 'center', fontSize: 15 }]}>
                              {number(line.packs)}
                            </Text>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={t('packMore')}
                              disabled={busy || line.packs >= 10000}
                              onPress={() => changePacks(line.offerId, line.packs + 1)}
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: 8,
                                backgroundColor: colors.primary,
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <AppIcon name="plus" size={15} color={colors.onPrimary} />
                            </Pressable>
                          </View>
                        </View>
                      </View>
                    </MotionCard>
                  ))}

                {dirty && <InfoBadge icon="warning" tone="warning" label={t('saveBeforeQuote')} />}

                {!comparing && (
                  <View style={styles.card}>
                    <View style={styles.spread}>
                      <Copy strong>
                        {t('basketCounts', {
                          items: number(cart.data.lines.length),
                          packs: number(cartPackCount),
                        })}
                      </Copy>
                      <TextAction
                        icon="compare"
                        label={t('compareBasket')}
                        disabled={busy || dirty || !addressId}
                        onPress={onCompare}
                      />
                    </View>
                    <Copy muted>{t('singleSupplierNote')}</Copy>
                  </View>
                )}

                {comparing && (
                  <Button
                    icon="compare"
                    label={t('allSupplierTotals')}
                    light
                    disabled={busy || dirty || !addressId}
                    onPress={() =>
                      void run(async () => {
                        if (!addressId) return;
                        setComparison(undefined);
                        setExpiredComparison(undefined);
                        const result = expectData(await api.POST('/recommendations/basket', { body: { addressId } }));
                        if (result.cartRevision !== cart.data?.revision) await cart.refetch();
                        setComparison(result);
                      })
                    }
                  />
                )}
                {comparisonExpired && <InfoBadge icon="warning" tone="warning" label={t('expiredComparison')} />}
                {basket?.options.length === 0 && <Copy muted>{t('noBasketOptions')}</Copy>}
                {!comparisonExpired &&
                  basket?.options.map((option) => (
                    <View key={option.supplierId} style={styles.card}>
                      <View style={styles.spread}>
                        <Copy strong>{isolate(option.supplierName)}</Copy>
                        <Text style={[styles.sectionHeading, { color: colors.primary }]}>
                          {isolate(amount(option.totals.totalMinor))}
                        </Text>
                      </View>
                      <Copy muted>
                        {t('delivery', {
                          amount: amount(option.totals.shippingMinor),
                          days: dayCount(option.deliveryDays),
                        })}
                      </Copy>
                      <Copy muted>{t('expires', { date: date(option.expiresAt) })}</Copy>
                      <OfferSheet supplier={option.supplierName}>
                        {option.lines.map((item) => (
                          <View key={item.offerId} style={styles.inset}>
                            <Copy strong>
                              {isolate(item.productName)} · {isolate(item.variantName)}
                            </Copy>
                            <MoneyRow
                              label={number(item.packs) + ' × ' + unit(item.saleUnit, item.packs)}
                              value={item.totalMinor}
                            />
                          </View>
                        ))}
                        <MoneyRow label={t('goodsLabel')} value={option.totals.merchandiseMinor} />
                        <MoneyRow label={t('taxLabel')} value={option.totals.taxMinor} />
                        <MoneyRow
                          label={t('shippingLabel', { days: dayCount(option.deliveryDays) })}
                          value={option.totals.shippingMinor}
                        />
                        <DeliveredTotal value={option.totals.totalMinor} />
                      </OfferSheet>
                    </View>
                  ))}
                {!comparing && !dirty && addressId && (
                  <BasketRecommendations
                    key={`${addressId}:${cart.data.revision}`}
                    addressId={addressId}
                    revision={cart.data.revision}
                    disabled={busy}
                  />
                )}
                {comparing && <Button icon="cart" label={t('cart')} disabled={busy} onPress={onCart} />}
              </>
            )}
          </Result>
        </>
      )}
      {problem !== undefined && (
        <StateCard title={t('quoteConflict')} icon="refresh" tone="warning">
          <Problem error={problem} />
        </StateCard>
      )}
      {busy && <Loading label={t('working')} />}
      {quote && (
        <CheckoutReview
          key={quote.id}
          quote={quote}
          addressId={addressId}
          revision={cart.data?.revision}
          preference={preference}
          checkingOrder={!!pendingConfirmation}
          busy={busy}
          onConfirm={() => confirmQuote(quote)}
          onRefresh={createQuote}
          onBack={() => setDraftQuote(undefined)}
        />
      )}
      {!quote && !comparing && !!cart.data?.lines.length && (
        <StickyBar
          label={isolate(cart.data.supplierName ?? '')}
          value={t('basketCounts', { items: number(cart.data.lines.length), packs: number(cartPackCount) })}
          ctaLabel={t('calculateTotal')}
          ctaIcon="calculate"
          disabled={busy || dirty || !addressId}
          busy={busy}
          onPress={createQuote}
        />
      )}
    </ScreenScroll>
  );
}

export function Orders({ onAddresses }: { onAddresses?: () => void }) {
  const { t, amount, date, number } = useLocale();
  const { styles, colors } = useTheme();
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [filter, setFilter] = useState<'all' | 'active' | 'delivered'>('all');
  const addresses = useAddresses();
  const savedAddress = addresses.data?.find((address) => address.isDefault) ?? addresses.data?.[0];
  const orders = useQuery({
    queryKey: ['orders', offset],
    queryFn: async ({ signal }) => expectData(await api.GET('/orders', { signal, params: { query: { offset } } })),
  });

  if (selected)
    return (
      <ScreenScroll key={selected}>
        <AppHeader mode="subpage" title={t('orderDetails')} onBack={() => setSelected(undefined)} />
        <OrderDetail id={selected} />
      </ScreenScroll>
    );

  const items = (orders.data?.items ?? []).filter((order) => {
    if (filter === 'delivered') return order.state === 'delivered';
    if (filter === 'active')
      return order.state !== 'delivered' && order.state !== 'cancelled' && order.state !== 'rejected';
    return true;
  });

  return (
    <ScreenScroll
      key="orders-list"
      refreshing={orders.isRefetching}
      onRefresh={() => {
        void orders.refetch();
      }}
    >
      <AppHeader mode="brand" addressLabel={savedAddress?.label} onAddressPress={onAddresses} />
      <View style={styles.spread}>
        <Heading title={t('orders')} />
        {orders.data && <Copy muted>{t('ordersCountLabel', { count: number(items.length) })}</Copy>}
      </View>
      <View style={styles.row}>
        {(
          [
            ['all', 'ordersFilterAll'],
            ['active', 'ordersFilterActive'],
            ['delivered', 'ordersFilterDelivered'],
          ] as const
        ).map(([key, labelKey]) => {
          const active = filter === key;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setFilter(key)}
              style={{
                paddingVertical: 7,
                paddingHorizontal: 14,
                borderRadius: 999,
                borderWidth: 1,
                backgroundColor: active ? colors.primary : colors.solid,
                borderColor: active ? colors.primary : colors.border,
              }}
            >
              <Text style={[styles.strong, { fontSize: 13, color: active ? colors.onPrimary : colors.ink }]}>
                {t(labelKey)}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Result result={orders} cached={!!orders.data}>
        {items.length === 0 && <StateCard title={t('noOrders')} icon="orders" />}
        {items.map((order) => {
          const packCount = order.snapshot.lines.reduce((sum, line) => sum + line.packs, 0);
          const shortRef = order.id.slice(0, 8).toUpperCase();
          return (
            <Pressable
              key={order.id}
              accessibilityRole="button"
              onPress={() => setSelected(order.id)}
              style={({ pressed }) => [styles.card, pressed && { opacity: 0.93 }]}
            >
              <View style={styles.spread}>
                <View style={{ flexShrink: 1, gap: 2 }}>
                  <Copy strong>
                    #{shortRef} · {isolate(order.snapshot.supplierName)}
                  </Copy>
                  <Copy muted>
                    {isolate(date(order.createdAt))} ·{' '}
                    {t('basketCounts', { items: number(order.snapshot.lines.length), packs: number(packCount) })} ·{' '}
                    {isolate(order.snapshot.address.label)}
                  </Copy>
                </View>
                <Text style={[styles.sectionHeading, { color: colors.ink }]}>
                  {isolate(amount(order.snapshot.totals.totalMinor))}
                </Text>
              </View>
              <View style={styles.row}>
                <OrderBadge state={order.state} />
                <InfoBadge icon="cash" tone="warning" label={t('unpaid')} />
              </View>
              {order.state !== 'cancelled' && order.state !== 'rejected' && <OrderProgress state={order.state} />}
            </Pressable>
          );
        })}
        <Pages offset={offset} next={orders.data?.nextOffset} change={setOffset} />
      </Result>
    </ScreenScroll>
  );
}

function OrderProgress({ state }: { state: Order['state'] }) {
  const { t, direction } = useLocale();
  const { colors, styles } = useTheme();
  const stepIndex =
    state === 'delivered' ? 3 : state === 'dispatched' ? 2 : state === 'accepted' || state === 'preparing' ? 1 : 0;
  const steps = ['orderStepPlaced', 'orderStepPreparing', 'orderStepDispatched', 'orderStepDelivered'] as const;
  return (
    <View style={{ direction, flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 4 }}>
      {steps.map((key, idx) => {
        const active = idx <= stepIndex;
        return (
          <View key={key} style={{ flex: 1, gap: 3 }}>
            <View
              style={{
                height: 4,
                borderRadius: 2,
                backgroundColor: active ? colors.primary : colors.border,
              }}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.text,
                {
                  fontSize: 10,
                  textAlign: 'center',
                  color: active ? colors.primary : colors.muted,
                },
              ]}
            >
              {t(key)}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function OrderDetail({ id }: { id: string }) {
  const { t, orderState, date, dayCount, number, unit } = useLocale();
  const { styles, colors } = useTheme();
  const client = useQueryClient();
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const order = useQuery({
    queryKey: ['order', id],
    queryFn: async ({ signal }) => expectData(await api.GET('/orders/{id}', { signal, params: { path: { id } } })),
  });
  async function cancel() {
    setBusy(true);
    setProblem(undefined);
    try {
      expectData(await api.POST('/orders/{id}/cancel', { params: { path: { id } }, body: { reason } }));
      await Promise.all([order.refetch(), client.invalidateQueries({ queryKey: ['orders'] })]);
    } catch (error) {
      setProblem(error);
    } finally {
      setBusy(false);
    }
  }
  const data = order.data;
  return (
    <Result result={order} cached={!!data}>
      {data && (
        <>
          <View style={styles.card}>
            <DetailRow
              icon="store"
              title={isolate(data.snapshot.supplierName)}
              subtitle={`${isolate(data.snapshot.address.label)} · ${isolate(data.snapshot.address.details)}`}
            />
            <View style={styles.row}>
              <OrderBadge state={data.state} />
              <InfoBadge icon="cash" tone="warning" label={t('unpaid')} />
            </View>
          </View>

          <View style={styles.card}>
            <Heading section title={t('reviewItems')} />
            {data.snapshot.lines.map((line) => (
              <View key={line.offerId} style={styles.inset}>
                <Copy strong>{isolate(line.productName)}</Copy>
                <MoneyRow
                  label={t('basketLine', {
                    variant: line.variantName,
                    packs: number(line.packs),
                    unit: unit(line.saleUnit, line.packs),
                    count: number(line.unitsPerPack),
                  })}
                  value={line.listedMinor}
                />
              </View>
            ))}
            <View style={styles.rule} />
            <MoneyRow label={t('goodsLabel')} value={data.snapshot.totals.merchandiseMinor} />
            <MoneyRow label={t('taxLabel')} value={data.snapshot.totals.taxMinor} />
            <MoneyRow
              label={t('shippingLabel', { days: dayCount(data.snapshot.terms.deliveryDays) })}
              value={data.snapshot.totals.shippingMinor}
            />
            <DeliveredTotal value={data.snapshot.totals.totalMinor} cod />
          </View>

          <View style={styles.card}>
            <Heading section title={t('orderTimelineTitle')} />
            {data.events.map((event, index) => (
              <View
                key={index}
                style={[
                  styles.inset,
                  styles.spread,
                  index === data.events.length - 1 && { backgroundColor: colors.selected, borderColor: colors.primary },
                ]}
              >
                <View style={{ flexShrink: 1 }}>
                  <Copy strong>{orderState(event.state)}</Copy>
                  {event.reason && <Copy muted>{isolate(event.reason)}</Copy>}
                </View>
                <Copy muted>{isolate(date(event.createdAt))}</Copy>
              </View>
            ))}
          </View>

          {problem !== undefined && <Problem error={problem} />}
          {data.state === 'placed' && (
            <View style={styles.card}>
              <Field label={t('cancellationReason')} value={reason} onChangeText={setReason} maxLength={240} />
              <Button
                icon="cancel"
                busy={busy}
                label={t('cancelOrder')}
                light
                disabled={!reason.trim()}
                onPress={() => void cancel()}
              />
            </View>
          )}
        </>
      )}
    </Result>
  );
}
