import { useState } from 'react';
import { View } from 'react-native';

import { CatalogTile } from './catalog-discovery';
import { CheckoutReview } from './checkout-review';
import { DetailRow } from './commerce-ui';
import { sampleOffers } from './comparison-fixture';
import { useLocale } from './locale';
import { PackField } from './pack-field';
import { sampleQuote } from './shopping-fixture';
import { useTheme } from './theme';
import { Button, Copy, wholeNumber } from './ui';

export function ShoppingPreview() {
  const { language, t, unit, amount, number } = useLocale();
  const { styles } = useTheme();
  const english = language === 'en';
  const offer = sampleOffers(english)[0];
  const [active, setActive] = useState(0);
  const [step, setStep] = useState<'products' | 'detail' | 'cart' | 'checkout' | 'done'>('products');
  const [draft, setDraft] = useState(() => offer.items.map((item) => String(item.packs)));
  const [issued, setIssued] = useState(Date.now);
  const counts = draft.map((value) => wholeNumber(value, 10000, 1) ?? 0);
  const quote = sampleQuote(offer, counts, english, issued);
  const chosen = quote.snapshot.lines[active];
  function calculate() {
    setIssued(Date.now());
    setStep('checkout');
  }
  return (
    <>
      <Copy muted>
        {english ? 'Sample basket only. No order will be sent.' : 'سلة تجريبية فقط. لن يتم إرسال أي طلب.'}
      </Copy>
      {step === 'products' && (
        <View style={styles.productGrid}>
          {quote.snapshot.lines.map((line, index) => (
            <CatalogTile
              key={line.offerId}
              select={() => {
                setActive(index);
                setStep('detail');
              }}
              product={{
                id: line.productId,
                name: line.productName,
                nameEn: line.productName,
                category: 'بقالة',
                categoryEn: 'Groceries',
                categoryId: 'groceries',
                brandId: 'demo',
                brand: line.variantName,
                image: null,
                offer: {
                  id: line.offerId,
                  unitPriceMinor: line.unitPriceMinor,
                  saleUnit: line.saleUnit,
                  minimumPacks: 1,
                  unitsPerPack: line.unitsPerPack,
                  taxIncluded: true,
                },
              }}
            />
          ))}
        </View>
      )}
      {step === 'detail' && (
        <>
          <View style={styles.feature}>
            <DetailRow icon="pack" title={chosen.productName} subtitle={chosen.variantName} />
          </View>
          <View style={styles.card}>
            <DetailRow
              icon="store"
              title={quote.snapshot.supplierName}
              subtitle={t('catalogPack', { count: number(chosen.unitsPerPack) })}
            />
            <Copy strong>
              {t('tierPrice', {
                amount: amount(chosen.unitPriceMinor),
                unit: unit(chosen.saleUnit),
                tax: t('taxIncluded'),
              })}
            </Copy>
            <PackField
              value={draft[active]}
              change={(value) => setDraft((prev) => prev.map((n, i) => (active === i ? value : n)))}
              unit={unit(chosen.saleUnit)}
              busy={false}
            />
            <Button icon="cart" label={t('saveQuantity')} disabled={!counts[active]} onPress={() => setStep('cart')} />
          </View>
          <Button label={t('back')} icon="back" light onPress={() => setStep('products')} />
        </>
      )}
      {step === 'cart' && (
        <>
          <View style={styles.feature}>
            <DetailRow icon="store" title={quote.snapshot.supplierName} subtitle={quote.snapshot.address.label} />
          </View>
          {offer.items.map((item, index) => (
            <View style={styles.card} key={item.offerId}>
              <DetailRow icon="pack" title={item.productName} subtitle={item.variantName} />
              <PackField
                value={draft[index]}
                change={(value) => setDraft((prev) => prev.map((n, i) => (index === i ? value : n)))}
                unit={unit(item.saleUnit)}
                busy={false}
              />
            </View>
          ))}
          <Button label={t('calculateTotal')} icon="calculate" disabled={counts.includes(0)} onPress={calculate} />
          <Button label={t('back')} icon="back" light onPress={() => setStep('products')} />
        </>
      )}
      {step === 'checkout' && (
        <CheckoutReview
          quote={quote}
          busy={false}
          checkingOrder={false}
          revision={1}
          addressId="dokki"
          onRefresh={calculate}
          onBack={() => setStep('cart')}
          onConfirm={() => setStep('done')}
        />
      )}
      {step === 'done' && (
        <Button
          label={english ? 'Repeat preview' : 'إعادة التجربة'}
          icon="refresh"
          onPress={() => {
            setDraft(offer.items.map((item) => String(item.packs)));
            setStep('products');
          }}
        />
      )}
    </>
  );
}
