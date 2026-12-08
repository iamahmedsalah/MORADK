import { expectData, type Offer } from '@moradk/api-client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { useLocale } from './locale';
import { Pages } from './purchase';
import { Heading, Result, StateCard, useAction } from './screens';
import { session } from './session';
import { useTheme } from './theme';
import { Button, Copy, Field, Problem, TextAction, wholeNumber } from './ui';

const { api } = session;
type Managed = Offer & { active: boolean; supplierSku: string | null };
type Mode = 'create' | 'edit' | 'price' | 'availability';
type DraftTier = { from: string; price: string };

export function SupplierOffers() {
  const { t, amount, date, number, unit } = useLocale();
  const { styles } = useTheme();
  const client = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [editor, setEditor] = useState<{ mode: Mode; offer?: Managed }>();
  const { busy, error, run } = useAction();
  const list = useQuery({
    queryKey: ['supplier-offers', offset],
    queryFn: async ({ signal }) =>
      expectData(await api.GET('/supplier/offers', { signal, params: { query: { offset } } })),
  });
  if (editor) {
    return (
      <OfferEditor
        {...editor}
        onBack={() => setEditor(undefined)}
        onSaved={async () => {
          await client.invalidateQueries({ queryKey: ['supplier-offers'] });
          if (editor.mode === 'create') setOffset(0);
          setEditor(undefined);
        }}
      />
    );
  }
  return (
    <>
      <Button icon="catalog" label={t('newOffer')} disabled={busy} onPress={() => setEditor({ mode: 'create' })} />
      {error !== undefined && <Problem error={error} />}
      <Result result={list} cached={!!list.data}>
        {list.data?.items.length === 0 && <StateCard title={t('noOffers')} icon="catalog" />}
        {list.data?.items.map((offer) => (
          <View key={offer.id} style={styles.card}>
            <Heading title={offer.productName} subtitle={offer.variantName} />
            <Copy>
              {number(offer.unitsPerPack)} · {unit(offer.saleUnit)}
            </Copy>
            <Copy strong>{amount(offer.tiers[0].unitPriceMinor)}</Copy>
            <Copy>
              {t(offer.active ? 'offerActive' : 'offerPaused')} ·{' '}
              {t(offer.available ? 'availableToOrder' : 'notAvailableToOrder')}
            </Copy>
            <Copy muted>{t('expires', { date: date(offer.availabilityExpiresAt) })}</Copy>
            <View style={styles.row}>
              <TextAction
                icon="catalog"
                label={t('editOffer')}
                disabled={busy}
                onPress={() => setEditor({ mode: 'edit', offer })}
              />
              <TextAction
                icon="calculate"
                label={t('quickPrice')}
                disabled={busy}
                onPress={() => setEditor({ mode: 'price', offer })}
              />
              <TextAction
                icon="delivery"
                label={t('offerAvailability')}
                disabled={busy}
                onPress={() => setEditor({ mode: 'availability', offer })}
              />
              <TextAction
                icon={offer.active ? 'cancel' : 'check'}
                label={t(offer.active ? 'pauseOffer' : 'resumeOffer')}
                disabled={busy}
                onPress={() =>
                  void run(async () => {
                    expectData(
                      await api.PUT('/supplier/offers/{id}/status', {
                        params: { path: { id: offer.id } },
                        body: { active: !offer.active },
                      }),
                    );
                    await client.invalidateQueries({ queryKey: ['supplier-offers'] });
                  })
                }
              />
            </View>
          </View>
        ))}
        <Pages offset={offset} next={list.data?.nextOffset} change={setOffset} />
      </Result>
    </>
  );
}

function OfferEditor({
  mode,
  offer,
  onBack,
  onSaved,
}: {
  mode: Mode;
  offer?: Managed;
  onBack: () => void;
  onSaved: () => Promise<void>;
}) {
  const { t } = useLocale();
  const { styles } = useTheme();
  const creating = mode === 'create';
  const full = creating || mode === 'edit';
  const title = {
    create: 'newOffer',
    edit: 'editOffer',
    price: 'quickPrice',
    availability: 'offerAvailability',
  } as const;
  const [variant, setVariant] = useState<{ id: string; name: string }>();
  const [saleUnit, setSaleUnit] = useState('carton');
  const [units, setUnits] = useState('12');
  const [tax, setTax] = useState('0');
  const [included, setIncluded] = useState(true);
  const [minimum, setMinimum] = useState(String(offer?.minimumPacks ?? 1));
  const [increment, setIncrement] = useState(String(offer?.incrementPacks ?? 1));
  const [available, setAvailable] = useState(offer?.available ?? true);
  const [sku, setSku] = useState(offer?.supplierSku ?? '');
  const [tiers, setTiers] = useState<DraftTier[]>(
    offer?.tiers.map((tier) => ({
      from: String(tier.fromPacks),
      price: String(tier.unitPriceMinor),
    })) ?? [{ from: '1', price: '' }],
  );
  const { busy, error, run } = useAction();
  const tierLimit = 20;

  const minimumPacks = wholeNumber(minimum, 10000, 1);
  const incrementPacks = wholeNumber(increment, 10000, 1);
  const unitsPerPack = wholeNumber(units, 10000, 1);
  const taxBasisPoints = wholeNumber(tax, 10000);
  const priceTiers = tiers.flatMap(({ from, price }) => {
    const fromPacks = wholeNumber(from, 10000, 1);
    const unitPriceMinor = wholeNumber(price, 2147483647, 1);
    return fromPacks && unitPriceMinor ? [{ fromPacks, unitPriceMinor }] : [];
  });
  const cleanSku = sku.trim() || null;
  const skuValid = !cleanSku || /^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/.test(cleanSku);
  const valid =
    !!minimumPacks &&
    !!incrementPacks &&
    priceTiers.length === tiers.length &&
    new Set(priceTiers.map((tier) => tier.fromPacks)).size === priceTiers.length &&
    skuValid &&
    (!creating || (!!variant && !!saleUnit.trim() && !!unitsPerPack && taxBasisPoints !== undefined));

  async function save() {
    if (!valid || !minimumPacks || !incrementPacks) return;
    const body = { minimumPacks, incrementPacks, available, tiers: priceTiers };
    if (offer) {
      const path = { id: offer.id };
      expectData(await api.PUT('/supplier/offers/{id}', { params: { path }, body }));
      if (mode === 'edit' && cleanSku !== offer.supplierSku)
        expectData(await api.PUT('/supplier/offers/{id}/sku', { params: { path }, body: { supplierSku: cleanSku } }));
    } else if (variant && unitsPerPack && taxBasisPoints !== undefined) {
      expectData(
        await api.POST('/supplier/offers', {
          body: {
            ...body,
            variantId: variant.id,
            unitsPerPack,
            saleUnit: saleUnit.trim(),
            taxBasisPoints,
            taxIncluded: included,
            supplierSku: cleanSku,
          },
        }),
      );
    }
    await onSaved();
  }
  return (
    <>
      <TextAction icon="back" label={t('back')} disabled={busy} onPress={onBack} />
      <Heading title={t(title[mode])} subtitle={offer?.productName} />
      {creating && <VariantPicker selected={variant} onSelect={setVariant} disabled={busy} />}
      <View style={styles.card}>
        {creating && (
          <>
            <Field
              label={t('saleUnit')}
              ltr
              value={saleUnit}
              onChangeText={setSaleUnit}
              editable={!busy}
              maxLength={16}
            />
            <Field
              label={t('unitsPerPack')}
              ltr
              keyboardType="number-pad"
              value={units}
              onChangeText={setUnits}
              editable={!busy}
              maxLength={5}
            />
            <Field
              label={t('taxBasisPoints')}
              ltr
              keyboardType="number-pad"
              value={tax}
              onChangeText={setTax}
              editable={!busy}
              maxLength={5}
            />
            <Button
              label={t('priceIncludesTax')}
              icon="check"
              light
              selected={included}
              disabled={busy}
              onPress={() => setIncluded(!included)}
            />
          </>
        )}
        {full && (
          <>
            <Field
              label={t('minPacks')}
              ltr
              keyboardType="number-pad"
              value={minimum}
              onChangeText={setMinimum}
              editable={!busy}
              maxLength={5}
            />
            <Field
              label={t('packIncrement')}
              ltr
              keyboardType="number-pad"
              value={increment}
              onChangeText={setIncrement}
              editable={!busy}
              maxLength={5}
            />
            <Field
              label={t('offerSku')}
              ltr
              autoCapitalize="none"
              value={sku}
              onChangeText={setSku}
              editable={!busy}
              maxLength={64}
            />
          </>
        )}
        {mode !== 'price' && (
          <Button
            label={t(available ? 'availableToOrder' : 'notAvailableToOrder')}
            icon={available ? 'check' : 'cancel'}
            light
            selected={available}
            disabled={busy}
            onPress={() => setAvailable(!available)}
          />
        )}
        {mode !== 'availability' && (
          <>
            {tiers.map((tier, index) => (
              <View key={index} style={styles.card}>
                <Field
                  label={t('tierFrom')}
                  ltr
                  keyboardType="number-pad"
                  value={tier.from}
                  editable={!busy}
                  maxLength={5}
                  onChangeText={(from) => setTiers(tiers.map((row, i) => (i === index ? { ...row, from } : row)))}
                />
                <Field
                  label={t('tierPriceMinor')}
                  ltr
                  keyboardType="number-pad"
                  value={tier.price}
                  editable={!busy}
                  maxLength={10}
                  onChangeText={(price) => setTiers(tiers.map((row, i) => (i === index ? { ...row, price } : row)))}
                />
                {tiers.length > 1 && (
                  <TextAction
                    icon="delete"
                    label={t('removeTier')}
                    disabled={busy}
                    onPress={() => setTiers(tiers.filter((_, i) => i !== index))}
                  />
                )}
              </View>
            ))}
            <TextAction
              label={t('addTier')}
              disabled={busy || tiers.length >= tierLimit}
              onPress={() => setTiers([...tiers, { from: '', price: '' }])}
            />
          </>
        )}
        {error !== undefined && <Problem error={error} />}
        {!valid && <Copy muted>{t('invalidValues')}</Copy>}
        <Button icon="check" label={t('saveChanges')} disabled={!valid} busy={busy} onPress={() => void run(save)} />
      </View>
    </>
  );
}

function VariantPicker({
  selected,
  onSelect,
  disabled,
}: {
  selected?: { id: string; name: string };
  onSelect: (variant: { id: string; name: string }) => void;
  disabled: boolean;
}) {
  const { t } = useLocale();
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const options = useQuery({
    queryKey: ['supplier-variants', search, offset],
    queryFn: async ({ signal }) =>
      expectData(
        await api.GET('/supplier/catalog/variants', {
          signal,
          params: { query: { search: search || undefined, offset } },
        }),
      ),
  });
  return (
    <>
      <Field label={t('findVariant')} value={draft} onChangeText={setDraft} editable={!disabled} maxLength={80} />
      <TextAction
        icon="search"
        label={t('search')}
        disabled={disabled}
        onPress={() => {
          setSearch(draft.trim());
          setOffset(0);
        }}
      />
      {selected && <Copy strong>{selected.name}</Copy>}
      <Result result={options}>
        {options.data?.items.length === 0 && <Copy muted>{t('noProducts')}</Copy>}
        {options.data?.items.map((item) => (
          <Button
            key={item.id}
            light
            label={item.productName + ' · ' + item.name}
            selected={selected?.id === item.id}
            disabled={disabled}
            onPress={() => onSelect({ id: item.id, name: item.productName + ' · ' + item.name })}
          />
        ))}
        <Pages offset={offset} next={options.data?.nextOffset} change={setOffset} />
      </Result>
    </>
  );
}
