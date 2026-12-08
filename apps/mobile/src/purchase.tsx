import { ApiError, expectData, type BasketComparison, type Offer, type Order, type Quote } from '@moradk/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';

import { BasketRecommendations } from './basket-recommendations';
import { CatalogTile, ProductCollections } from './catalog-discovery';
import { isolate, useLocale } from './locale';
import { Result, Heading, OrderBadge, StateCard } from './screens';
import { session } from './session';
import { useTheme } from './theme';
import { Button, Copy, Field, Loading, Problem, westernDigits, wholeNumber } from './ui';
import { VoiceReview, type VoiceSuggestion } from './voice-review';

const { api } = session;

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
  onCart,
  onAddresses,
  departments,
}: {
  onCart: () => void;
  onAddresses: () => void;
  departments: boolean;
}) {
  const { t, language, unit } = useLocale();
  const { styles } = useTheme();
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [suggest, setSuggest] = useState('');
  const [offset, setOffset] = useState(0);
  const [product, setProduct] = useState<string>();
  const [voice, setVoice] = useState(false);
  const [categoryId, setCategory] = useState<string>();
  const [brandId, setBrand] = useState<string>();
  const [saleUnit, setSaleUnit] = useState<string>();
  const [brandDraft, setBrandDraft] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const addresses = useAddresses();
  const savedAddress = addresses.data?.find((address) => address.isDefault) ?? addresses.data?.[0];
  const addressId = savedAddress?.id;
  const narrow = !!search || !!categoryId || !!brandId || !!saleUnit || availableOnly;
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
    enabled: suggest.length >= 2 && suggest !== search && suggest === draft.trim() && !product && !voice,
    queryFn: async ({ signal }) =>
      expectData(
        await api.GET('/catalog/search/suggestions', { signal, params: { query: { search: suggest, addressId } } }),
      ),
  });
  const catalog = useQuery({
    queryKey: ['catalog-search', search, offset, categoryId, brandId, saleUnit, availableOnly, addressId],
    enabled: !product && !voice && (narrow || (!addressId && !departments)),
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
              availableOnly: availableOnly && addressId ? 'true' : undefined,
            },
          },
        }),
      ),
  });
  const submit = () => {
    setOffset(0);
    setSearch(draft.trim());
  };
  if (product)
    return (
      <ProductDetail
        key={product}
        id={product}
        addressId={addressId}
        onProduct={setProduct}
        onBack={() => setProduct(undefined)}
      />
    );
  if (voice)
    return (
      <>
        <View style={styles.row}>
          <Button icon="back" light label={t('back')} onPress={() => setVoice(false)} />
          <Button icon="cart" light label={t('cart')} onPress={onCart} />
        </View>
        <VoiceReview
          renderOffers={(id, suggestion) => (
            <Offers key={id} productId={id} addressId={addressId} suggestion={suggestion} />
          )}
        />
      </>
    );
  const selectableBrands = facets.data?.brands.filter((item) =>
    item.name.toLowerCase().includes(brandDraft.trim().toLowerCase()),
  );
  return (
    <>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Button icon="map" light label={savedAddress ? savedAddress.label : t('pickAddress')} onPress={onAddresses} />
        <Button icon="cart" light label={t('cart')} onPress={onCart} />
      </View>
      <Field
        label={t('searchProduct')}
        value={draft}
        onChangeText={setDraft}
        returnKeyType="search"
        onSubmitEditing={submit}
        maxLength={80}
      />
      <View style={styles.row}>
        <Button icon="search" label={t('search')} onPress={submit} />
        <Button icon="mic" light label={t('voiceSearch')} onPress={() => setVoice(true)} />
        <Button
          icon={filtersOpen ? 'collapse' : 'expand'}
          light
          label={t('searchFilters')}
          onPress={() => setFiltersOpen(!filtersOpen)}
        />
      </View>
      {suggest === draft.trim() && suggest !== search && !!suggestions.data?.suggestions.length && (
        <View style={styles.card}>
          <Copy strong>{t('searchSuggestions')}</Copy>
          {suggestions.data.suggestions.map((item) => (
            <Button
              key={item.id}
              icon="search"
              light
              label={language === 'en' ? (item.nameEn ?? item.name) : item.name}
              onPress={() => setProduct(item.id)}
            />
          ))}
        </View>
      )}
      <Result result={facets} cached={!!facets.data}>
        <View style={styles.row}>
          <Button
            label={t('allCategories')}
            selected={!categoryId}
            light
            onPress={() => {
              setCategory(undefined);
              setOffset(0);
            }}
          />
          {facets.data?.categories.map((item) => (
            <Button
              key={item.id}
              label={language === 'en' ? (item.nameEn ?? item.name) : item.name}
              selected={categoryId === item.id}
              light
              onPress={() => {
                setCategory(item.id === categoryId ? undefined : item.id);
                setOffset(0);
              }}
            />
          ))}
        </View>
      </Result>
      {filtersOpen && (
        <View style={styles.card}>
          {addressId && (
            <Button
              icon="map"
              label={t('catalogInArea')}
              light
              selected={availableOnly}
              onPress={() => {
                setAvailableOnly(!availableOnly);
                setOffset(0);
              }}
            />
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
            {selectableBrands?.slice(0, 25).map((item) => (
              <Button
                key={item.id}
                label={item.name}
                selected={brandId === item.id}
                light
                onPress={() => {
                  setBrand(item.id === brandId ? undefined : item.id);
                  setOffset(0);
                }}
              />
            ))}
          </View>
        </View>
      )}
      {narrow && <Heading title={t('searchResults')} />}
      {!narrow && !departments && addressId && <ProductCollections addressId={addressId} onProduct={setProduct} />}
      {(narrow || (!addressId && !departments)) && (
        <Result result={catalog} cached={!!catalog.data}>
          {catalog.data?.items.length === 0 && <StateCard icon="search" title={t('noProducts')} />}
          <View style={styles.productGrid}>
            {catalog.data?.items.map((item) => (
              <CatalogTile key={item.id} product={item} select={() => setProduct(item.id)} />
            ))}
          </View>
          <Pages offset={offset} next={catalog.data?.nextOffset} change={setOffset} />
        </Result>
      )}
    </>
  );
}

function ProductDetail({
  id,
  addressId,
  onProduct,
  onBack,
}: {
  id: string;
  addressId?: string;
  onProduct: (id: string) => void;
  onBack: () => void;
}) {
  const { t } = useLocale();
  const product = useQuery({
    queryKey: ['product', id],
    queryFn: async ({ signal }) =>
      expectData(await api.GET('/catalog/products/{id}', { signal, params: { path: { id } } })),
  });
  return (
    <>
      <Button icon="back" light label={t('back')} onPress={onBack} />
      <Result result={product}>
        {product.data && (
          <>
            <StateCard
              title={product.data.name}
              text={product.data.brand + ' · ' + product.data.category}
              icon="catalog"
            />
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
  const invalidSuggestion =
    !!suggestion &&
    !!offer &&
    (quantity < offer.minimumPacks || quantity > 10000 || (quantity - offer.minimumPacks) % offer.incrementPacks !== 0);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  async function add(replaceSupplier = false) {
    if (!active.current || pending.current) return;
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
          <Copy strong>{offer.supplierName}</Copy>
          <Copy>
            {t('packSize', { variant: offer.variantName, count: number(offer.unitsPerPack), unit: saleUnit })}
          </Copy>
          <Copy muted>
            {t('packMinimum', { minimum: number(offer.minimumPacks), increment: number(offer.incrementPacks) })}
          </Copy>
          <Copy muted>{t(offer.available ? 'availability' : 'unavailable')}</Copy>
          <Field
            label={t('packQuantity', { unit: saleUnit })}
            ltr
            keyboardType="number-pad"
            value={packs}
            editable={!busy}
            onChangeText={(value) => {
              setPacks(value);
              setAdded(false);
            }}
            maxLength={5}
          />
          {!!packs && invalidSuggestion && <Copy muted>{t('voicePackInvalid')}</Copy>}
          {selectedTier && (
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
          busy || invalidSuggestion || offer?.available === false || !/^\d+$/.test(westernDigits(packs)) || quantity < 1
        }
        onPress={() => void add()}
      />
    </View>
  );
}

export function useAddresses() {
  return useQuery({
    queryKey: ['addresses'],
    queryFn: async ({ signal }) => expectData(await api.GET('/organizations/current/addresses', { signal })),
  });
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
  const [quote, setQuote] = useState<Quote>();
  const [comparison, setComparison] = useState<BasketComparison>();
  const [expiredComparison, setExpiredComparison] = useState<BasketComparison>();
  const [problem, setProblem] = useState<unknown>();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const addressId =
    addresses.data?.find((item) => item.id === address)?.id ??
    (addresses.data?.find((item) => item.isDefault) ?? addresses.data?.[0])?.id;
  const basket =
    comparison && comparison.addressId === addressId && comparison.cartRevision === cart.data?.revision
      ? comparison
      : undefined;
  const comparisonExpired = basket !== undefined && basket === expiredComparison;

  useEffect(() => {
    if (!basket?.options.length) return;
    const deadline = Math.min(...basket.options.map(({ expiresAt }) => Date.parse(expiresAt)));
    const timer = setTimeout(() => setExpiredComparison(basket), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [basket]);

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
        ['QUOTE_CHANGED', 'QUOTE_EXPIRED', 'AVAILABILITY_STALE', 'OFFER_CHANGED', 'CART_EMPTY'].includes(error.code)
      ) {
        setQuote(undefined);
        void cart.refetch();
      }
      setProblem(error);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function changePacks(offerId: string, packs: number) {
    void run(async () => {
      client.setQueryData(
        ['cart'],
        expectData(
          await api.PUT('/cart/lines/{offerId}', {
            params: { path: { offerId } },
            body: { packs },
          }),
        ),
      );
      setQuote(undefined);
      setComparison(undefined);
    });
  }

  return (
    <Result result={cart} cached={!!cart.data}>
      {!cart.data?.lines.length ? (
        <StateCard title={t('cartEmpty')} icon="cart" />
      ) : (
        !quote && (
          <>
            <Copy strong>{cart.data.supplierName}</Copy>
            {cart.data.lines.map((line) => (
              <View key={line.offerId} style={styles.card}>
                <Copy strong>{line.productName}</Copy>
                <Copy>
                  {t('basketLine', {
                    variant: line.variantName,
                    packs: number(line.packs),
                    unit: unit(line.saleUnit, line.packs),
                    count: number(line.unitsPerPack),
                  })}
                </Copy>
                <CartQuantity
                  key={line.packs}
                  packs={line.packs}
                  unit={unit(line.saleUnit)}
                  busy={busy}
                  onSave={(packs) => changePacks(line.offerId, packs)}
                />
              </View>
            ))}
            <Copy strong>{t('deliveryAddress')}</Copy>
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
                    setQuote(undefined);
                    setComparison(undefined);
                  }}
                />
              ))}
            </Result>
            {comparing && (
              <Button
                icon="compare"
                label={t('compareBasket')}
                light
                disabled={busy || !addressId}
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
                </View>
              ))}
            {addressId && (
              <BasketRecommendations
                key={`${addressId}:${cart.data.revision}`}
                addressId={addressId}
                revision={cart.data.revision}
                disabled={busy}
                refreshCart={() => void cart.refetch()}
              />
            )}
            {comparing ? (
              <Button icon="cart" label={t('cart')} disabled={busy} onPress={onCart} />
            ) : (
              <>
                <Button
                  icon="compare"
                  light
                  label={t('comparisonTab')}
                  disabled={busy || !addressId}
                  onPress={onCompare}
                />
                <Button
                  icon="calculate"
                  label={t('calculateTotal')}
                  disabled={busy || !addressId}
                  onPress={() =>
                    void run(async () => {
                      if (addressId) setQuote(expectData(await api.POST('/checkout/quotes', { body: { addressId } })));
                    })
                  }
                />
              </>
            )}
          </>
        )
      )}
      {problem !== undefined && (
        <StateCard title={t('quoteConflict')} icon="refresh">
          <Problem error={problem} />
        </StateCard>
      )}
      {busy && <Loading label={t('working')} />}
      {quote && (
        <View style={styles.card}>
          <Heading title={t('checkout')} subtitle={t('cashOnDelivery')} />
          <Copy strong>{quote.snapshot.supplierName}</Copy>
          <Copy>
            {quote.snapshot.address.label} · {isolate(quote.snapshot.address.details)}
          </Copy>
          {quote.snapshot.lines.map((line) => (
            <Copy key={line.offerId}>
              {isolate(line.productName)} · {isolate(number(line.packs) + ' × ' + amount(line.unitPriceMinor))}
            </Copy>
          ))}
          <Copy>{t('itemSubtotal', { amount: amount(quote.snapshot.totals.merchandiseMinor) })}</Copy>
          <Copy>{t('taxTotal', { amount: amount(quote.snapshot.totals.taxMinor) })}</Copy>
          <Copy>
            {t('delivery', {
              amount: amount(quote.snapshot.totals.shippingMinor),
              days: dayCount(quote.snapshot.terms.deliveryDays),
            })}
          </Copy>
          <Copy strong>{t('payableTotal', { amount: amount(quote.snapshot.totals.totalMinor) })}</Copy>
          <Copy muted>{t('expires', { date: date(quote.expiresAt) })}</Copy>
          <Button
            icon="check"
            label={t('confirmOrder')}
            busy={busy}
            onPress={() =>
              void run(async () => {
                const order = expectData(
                  await api.POST('/orders', {
                    params: { header: { 'idempotency-key': 'order:' + quote.id } },
                    body: { quoteId: quote.id },
                  }),
                );
                void Promise.all([
                  client.invalidateQueries({ queryKey: ['cart'] }),
                  client.invalidateQueries({ queryKey: ['orders'] }),
                ]);
                onOrder(order);
              })
            }
          />
          <Button icon="back" light label={t('backToCart')} disabled={busy} onPress={() => setQuote(undefined)} />
        </View>
      )}
    </Result>
  );
}

function CartQuantity({
  packs,
  unit,
  busy,
  onSave,
}: {
  packs: number;
  unit: string;
  busy: boolean;
  onSave: (packs: number) => void;
}) {
  const { t } = useLocale();
  const { styles } = useTheme();
  const [draft, setDraft] = useState(String(packs));
  const count = wholeNumber(draft, 10000, 1);
  return (
    <>
      <Field
        label={t('packQuantity', { unit })}
        keyboardType="number-pad"
        ltr
        value={draft}
        onChangeText={setDraft}
        editable={!busy}
        maxLength={5}
      />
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
