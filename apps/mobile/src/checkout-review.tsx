import type { BasketRecommendation, Quote } from '@moradk/api-client';
import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';

import { basketSnapshotError } from './basket-snapshot';
import { checkoutQuoteError, compareCheckoutQuote } from './checkout-quote';
import { isolate, useLocale } from './locale';
import { Heading } from './screens';
import { useTheme } from './theme';
import { Button, Copy } from './ui';

export function CheckoutReview({
  quote,
  addressId,
  revision,
  preference,
  checkingOrder,
  busy,
  onConfirm,
  onRefresh,
  onBack,
}: {
  quote: Quote;
  addressId?: string;
  revision?: number;
  preference?: BasketRecommendation;
  checkingOrder: boolean;
  busy: boolean;
  onConfirm: () => void;
  onRefresh: () => void;
  onBack: () => void;
}) {
  const { t, amount, date, dayCount, number } = useLocale();
  const { styles } = useTheme();
  const [now, setNow] = useState(Date.now);
  const deadline = Math.min(
    ...[quote.expiresAt, preference?.snapshotExpiresAt]
      .filter((value): value is string => !!value)
      .map((value) => Date.parse(value))
      .filter((value) => value > now),
  );
  useEffect(() => {
    if (!Number.isFinite(deadline)) return;
    const timer = setTimeout(() => setNow(Math.max(Date.now(), deadline)), Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [deadline]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(Date.now());
    });
    return () => subscription.remove();
  }, []);

  const issue = checkoutQuoteError(quote, addressId, revision, now);
  const showPrice = !issue && !checkingOrder;
  const selected =
    showPrice && preference && !basketSnapshotError(preference, quote.snapshot.address.id, quote.cartRevision, now)
      ? preference.results.find((option) => option.strategy === preference.selection?.strategy && option.available)
      : undefined;
  return (
    <View style={styles.card}>
      <Heading title={t('checkout')} subtitle={t('cashOnDelivery')} />
      {checkingOrder && <Copy strong>{t('checkoutConfirmationPending')}</Copy>}
      {issue && !checkingOrder && (
        <Copy strong>{t(issue === 'QUOTE_EXPIRED' ? 'checkoutQuoteExpired' : 'checkoutCartChanged')}</Copy>
      )}
      {showPrice && (
        <>
          <Copy strong>{isolate(quote.snapshot.supplierName)}</Copy>
          <Copy>
            {isolate(quote.snapshot.address.label)} · {isolate(quote.snapshot.address.details)}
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
          {selected?.available && selected.items[0] && (
            <View style={styles.card}>
              <Copy strong>{t('checkoutSavedStrategy', { strategy: t(selected.strategy) })}</Copy>
              <Copy muted>
                {t('checkoutComparedTotal', {
                  supplier: isolate(selected.items[0].supplierName),
                  amount: amount(Number(selected.totalCost.replace('.', ''))),
                })}
              </Copy>
              <Copy muted>{t(compareCheckoutQuote(quote.snapshot, selected))}</Copy>
            </View>
          )}
        </>
      )}
      {issue && !checkingOrder ? (
        <Button
          icon="refresh"
          label={t('checkoutRefreshQuote')}
          busy={busy}
          disabled={!addressId}
          onPress={onRefresh}
        />
      ) : (
        <Button
          icon="check"
          label={t(checkingOrder ? 'checkoutRetryConfirmation' : 'confirmOrder')}
          busy={busy}
          onPress={onConfirm}
        />
      )}
      <Button icon="back" light label={t('backToCart')} disabled={busy || checkingOrder} onPress={onBack} />
    </View>
  );
}
