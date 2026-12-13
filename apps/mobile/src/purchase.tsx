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
import { Alert, Keyboard, Modal, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BasketRecommendations } from './basket-recommendations';
import { basketStrategyKey } from './basket-snapshot';
import { Addresses, useAddresses } from './business';
import {
  CatalogSearchBar,
  CatalogTile,
  ProductArtwork,
  DepartmentTiles,
  ProductCollections,
} from './catalog-discovery';
import { checkoutQuoteError, orderConfirmationUncertain } from './checkout-quote';
import { CheckoutReview } from './checkout-review';
import { DetailRow, MoneyRow, DeliveredTotal } from './commerce-ui';
import { isolate, useLocale } from './locale';
import { OfferSheet } from './offer-sheet';
import { PackField } from './pack-field';
import { packSteps } from './pack-steps';
import { Result, Heading, OrderBadge, ScreenHeader, ScreenScroll, StateCard } from './screens';
import { session } from './session';
import { useTheme } from './theme';
import { Button, Copy, Field, Loading, Problem, TextAction, westernDigits, wholeNumber } from './ui';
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
  onDepartments,
  registerBack,
}: {
  departments: boolean;
  onDepartments: () => void;
  registerBack: (action: () => void) => () => void;
}) {
  const { t, language, number, unit } = useLocale();
  const { styles } = useTheme();
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [suggest, setSuggest] = useState('');
  const [page, setPage] = useState<{ addressId?: string; offset: number }>({ offset: 0 });
  const [product, setProduct] = useState<CatalogSearchProduct>();
  const [voice, setVoice] = useState(false);
  const [categoryId, setCategory] = useState<string>();
  const [brandId, setBrand] = useState<string>();
  const [saleUnit, setSaleUnit] = useState<string>();
  const [brandDraft, setBrandDraft] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [addressBook, setAddressBook] = useState(false);
  const addresses = useAddresses();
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
  const showProducts = narrow || (!addressId && !departments && !addresses.isPending);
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
  const addressLabel = savedAddress
    ? t('deliveryDestination', { address: isolate(savedAddress.label) })
    : t('pickAddress');
  return (
    <ScreenScroll key="browse">
      <View style={styles.feature}>
        <Heading title={t(departments ? 'departments' : narrow ? 'searchResults' : 'shopIntro')} />
        <TextAction icon="map" label={addressLabel} onPress={openAddresses} />
        <CatalogSearchBar value={draft} onChangeText={setDraft} onSearch={submit} onVoice={() => setVoice(true)} />
      </View>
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
      <View style={styles.row}>
        {narrow && (
          <View style={styles.headerTitle}>
            <Copy strong>{search ? isolate(search) : t('catalogProducts')}</Copy>
          </View>
        )}
        <Button
          icon={filtersOpen ? 'collapse' : 'expand'}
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
      {!narrow && !filtersOpen && (
        <Result result={facets} cached={!!facets.data}>
          {!departments && categories.length > 0 && (
            <View style={styles.row}>
              <View style={styles.headerTitle}>
                <Heading section title={t('departments')} />
              </View>
              <TextAction label={t('browseDepartments')} icon="next" onPress={onDepartments} />
            </View>
          )}
          {facets.data && categories.length === 0 && <Copy muted>{t('noDepartments')}</Copy>}
          {categories.length > 0 && (
            <DepartmentTiles categories={departments ? categories : categories.slice(0, 6)} onSelect={chooseCategory} />
          )}
        </Result>
      )}
      {!narrow && !departments && addressId && <ProductCollections addressId={addressId} onProduct={openProduct} />}
      {showProducts && !narrow && <Heading section title={t('catalogProducts')} />}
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
  onProduct,
  onBack,
}: {
  item: CatalogSearchProduct;
  addressId?: string;
  onProduct: (item: CatalogSearchProduct) => void;
  onBack: () => void;
}) {
  const { id } = item;
  const { t, language } = useLocale();
  const { styles } = useTheme();
  const product = useQuery({
    queryKey: ['product', id],
    queryFn: async ({ signal }) =>
      expectData(await api.GET('/catalog/products/{id}', { signal, params: { path: { id } } })),
  });
  return (
    <>
      <ScreenHeader title={t('productDetails')} onBack={onBack} />
      <Result result={product}>
        {product.data && (
          <>
            <View style={styles.feature}>
              <DetailRow
                icon="pack"
                title={isolate(language === 'en' ? (item.nameEn ?? product.data.name) : product.data.name)}
                subtitle={
                  isolate(product.data.brand) +
                  ' · ' +
                  isolate(language === 'en' ? (item.categoryEn ?? product.data.category) : product.data.category)
                }
              />
            </View>
            {item.image && <ProductArtwork large image={item.image} />}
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
  const { styles } = useTheme();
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
  const selectedTier = offer && [...offer.tiers].reverse().find((tier) => quantity >= tier.fromPacks);
  const saleUnit = unit(offer?.saleUnit ?? '');
  const invalidPacks = !!offer && !packSteps(quantity, offer.minimumPacks, offer.incrementPacks).valid;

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
          <DetailRow icon="store" title={isolate(offer.supplierName)} />
          <Copy>
            {t('packSize', { variant: offer.variantName, count: number(offer.unitsPerPack), unit: saleUnit })}
          </Copy>
          <Copy muted>
            {t('packMinimum', { minimum: number(offer.minimumPacks), increment: number(offer.incrementPacks) })}
          </Copy>
          <Copy muted>{t(offer.available ? 'availability' : 'unavailable')}</Copy>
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
          {!!packs && invalidPacks && <Copy muted>{t('voicePackInvalid')}</Copy>}
          {selectedTier && !invalidPacks && (
            <Copy strong>
              {t('tierPrice', {
                amount: amount(selectedTier.unitPriceMinor),
                unit: saleUnit,
                tax: t(offer.taxIncluded ? 'taxIncluded' : 'beforeTax'),
              })}
            </Copy>
          )}
        </>
      )}
      {problem !== undefined && <Problem error={problem} />}
      {added && <Copy strong>{t('quantitySaved')}</Copy>}
      <Button
        icon="cart"
        busy={busy}
        label={t(suggestion ? 'voiceAddToCart' : offer ? 'saveQuantity' : 'chooseOffer')}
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
}: {
  comparing: boolean;
  onOrder: (order: Order) => void;
  onAddresses: () => void;
  onCart: () => void;
  onCompare: () => void;
}) {
  const { t, number, amount, date, dayCount, unit } = useLocale();
  const { styles } = useTheme();
  const client = useQueryClient();
  const cart = useQuery({
    queryKey: ['cart'],
    queryFn: async ({ signal }) => expectData(await api.GET('/cart', { signal })),
  });
  const addresses = useAddresses();
  const [address, setAddress] = useState<string>();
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

  return (
    <ScreenScroll
      key={quote ? 'checkout' : 'cart'}
      refreshing={refreshing}
      onRefresh={busy ? undefined : () => void refreshCart()}
    >
      {!quote && (
        <>
          <ScreenHeader title={t(comparing ? 'comparisonTab' : 'cart')} />
          <Result result={cart} cached={!!cart.data}>
            {!cart.data?.lines.length ? (
              <StateCard title={t('cartEmpty')} icon="cart" />
            ) : (
              <>
                <View style={styles.feature}>
                  <DetailRow
                    icon="store"
                    title={isolate(cart.data.supplierName ?? '')}
                    subtitle={t('basketCounts', {
                      items: number(cart.data.lines.length),
                      packs: number(cart.data.lines.reduce((sum, item) => sum + item.packs, 0)),
                    })}
                  />
                  {!comparing && <Copy muted>{t('cartHint')}</Copy>}
                </View>
                {cart.data.lines.map((line) => (
                  <View key={line.offerId} style={styles.card}>
                    <DetailRow icon="pack" title={isolate(line.productName)} />
                    <Copy>
                      {t('basketLine', {
                        variant: line.variantName,
                        packs: number(line.packs),
                        unit: unit(line.saleUnit, line.packs),
                        count: number(line.unitsPerPack),
                      })}
                    </Copy>
                    <CartQuantity
                      draft={
                        edits[line.offerId]?.original === line.packs ? edits[line.offerId].draft : String(line.packs)
                      }
                      setDraft={(draft) => {
                        setEdits((prev) => ({ ...prev, [line.offerId]: { original: line.packs, draft } }));
                        setComparison(undefined);
                      }}
                      packs={line.packs}
                      unit={unit(line.saleUnit)}
                      busy={busy}
                      onSave={(packs) => changePacks(line.offerId, packs)}
                    />
                  </View>
                ))}
                {dirty && <Copy strong>{t('saveBeforeQuote')}</Copy>}
                <Heading section title={t('deliveryAddress')} />
                <Button icon="map" label={t('addresses')} light disabled={busy} onPress={onAddresses} />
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
                        setDraftQuote(undefined);
                        setComparison(undefined);
                      }}
                    />
                  ))}
                </Result>
                {!comparing && (
                  <>
                    <Button
                      icon="calculate"
                      label={t('calculateTotal')}
                      disabled={busy || dirty || !addressId}
                      onPress={createQuote}
                    />
                    <TextAction
                      icon="compare"
                      label={t('comparisonTab')}
                      disabled={busy || dirty || !addressId}
                      onPress={onCompare}
                    />
                  </>
                )}
                {comparing && (
                  <Button
                    icon="compare"
                    label={t('compareBasket')}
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
                {comparisonExpired && <Copy muted>{t('expiredComparison')}</Copy>}
                {basket?.options.length === 0 && <Copy muted>{t('noBasketOptions')}</Copy>}
                {!comparisonExpired &&
                  basket?.options.map((option) => (
                    <View key={option.supplierId} style={styles.card}>
                      <Copy strong>
                        {isolate(option.supplierName)} · {isolate(amount(option.totals.totalMinor))}
                      </Copy>
                      <Copy>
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
                {!dirty && addressId && (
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
        <StateCard title={t('quoteConflict')} icon="refresh">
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
    </ScreenScroll>
  );
}

function CartQuantity({
  draft,
  setDraft,
  packs,
  unit,
  busy,
  onSave,
}: {
  packs: number;
  unit: string;
  busy: boolean;
  draft: string;
  setDraft: (value: string) => void;
  onSave: (packs: number) => void;
}) {
  const { t } = useLocale();
  const { styles } = useTheme();

  const count = wholeNumber(draft, 10000, 1);
  return (
    <>
      <PackField unit={unit} value={draft} change={setDraft} busy={busy} />
      <View style={styles.row}>
        <Button
          icon="check"
          light
          label={t('saveQuantity')}
          disabled={busy || count === undefined || count === packs}
          onPress={() => {
            if (count !== undefined) onSave(count);
          }}
        />
        {count !== packs && (
          <Button light icon="cancel" disabled={busy} label={t('resetCount')} onPress={() => setDraft(String(packs))} />
        )}
        <Button icon="delete" label={t('removeLine')} light disabled={busy} onPress={() => onSave(0)} />
      </View>
    </>
  );
}

export function Orders() {
  const { t, amount, date } = useLocale();
  const { styles } = useTheme();
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string>();
  const orders = useQuery({
    queryKey: ['orders', offset],
    queryFn: async ({ signal }) => expectData(await api.GET('/orders', { signal, params: { query: { offset } } })),
  });
  if (selected)
    return (
      <>
        <Button icon="back" label={t('back')} light onPress={() => setSelected(undefined)} />
        <Heading title={t('orderDetails')} />
        <OrderDetail id={selected} />
      </>
    );
  return (
    <>
      <Button
        icon="refresh"
        label={t('refreshOrders')}
        light
        onPress={() => {
          void orders.refetch();
        }}
      />
      <Result result={orders} cached={!!orders.data}>
        {orders.data?.items.length === 0 && <StateCard title={t('noOrders')} icon="orders" />}
        {orders.data?.items.map((order) => (
          <View key={order.id} style={styles.card}>
            <Heading title={order.snapshot.supplierName} />
            <OrderBadge state={order.state} />
            <Copy>
              {isolate(amount(order.snapshot.totals.totalMinor))} · {isolate(date(order.createdAt))}
            </Copy>
            <Copy muted>{t('unpaid')}</Copy>
            <Button icon="orders" label={t('orderDetails')} light onPress={() => setSelected(order.id)} />
          </View>
        ))}
        <Pages offset={offset} next={orders.data?.nextOffset} change={setOffset} />
      </Result>
    </>
  );
}

function OrderDetail({ id }: { id: string }) {
  const { t, orderState, date, number, unit } = useLocale();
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
  return (
    <Result result={order} cached={!!order.data}>
      <Copy>{order.data?.snapshot.address.details}</Copy>
      {order.data?.snapshot.lines.map((line) => (
        <Copy key={line.offerId}>
          {isolate(line.productName)} · {isolate(line.variantName)} ·{' '}
          {isolate(number(line.packs) + ' ' + unit(line.saleUnit, line.packs))}
        </Copy>
      ))}
      {order.data?.events.map((event, index) => (
        <Copy key={index} muted>
          {orderState(event.state)} · {isolate(date(event.createdAt))}
          {event.reason && ' · ' + isolate(event.reason)}
        </Copy>
      ))}
      {problem !== undefined && <Problem error={problem} />}
      {order.data?.state === 'placed' && (
        <>
          <Field label={t('cancellationReason')} value={reason} onChangeText={setReason} maxLength={240} />
          <Button
            icon="cancel"
            busy={busy}
            label={t('cancelOrder')}
            light
            disabled={!reason.trim()}
            onPress={() => void cancel()}
          />
        </>
      )}
    </Result>
  );
}
