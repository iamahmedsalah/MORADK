import type { BasketRecommendation, Quote } from '@moradk/api-client';
import { useEffect, useState } from 'react';
import { AppState, Text, View } from 'react-native';

import { AppHeader } from './app-header';
import { basketSnapshotError } from './basket-snapshot';
import { checkoutQuoteError, compareCheckoutQuote } from './checkout-quote';
import { DetailRow, MoneyRow } from './commerce-ui';
import { AppIcon } from './icons';
import { isolate, useLocale } from './locale';
import { MotionCard } from './motion';
import { useTheme } from './theme';
import { Button, Copy, InfoBadge, StickyBar } from './ui';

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
  const { t, amount, date, dayCount, number, unit } = useLocale();
  const { styles, colors } = useTheme();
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

  const { lines, totals, address, terms } = quote.snapshot;
  const issue = checkoutQuoteError(quote, addressId, revision, now);
  const showPrice = !issue && !checkingOrder;
  const selected =
    showPrice && preference && !basketSnapshotError(preference, quote.snapshot.address.id, quote.cartRevision, now)
      ? preference.results.find((option) => option.strategy === preference.selection?.strategy && option.available)
      : undefined;

  return (
    <>
      <AppHeader
        mode="subpage"
        title={t(issue && !checkingOrder ? 'checkoutRefreshQuote' : 'checkout')}
        onBack={busy || checkingOrder ? undefined : onBack}
      />

      {checkingOrder && (
        <View style={[styles.alertBanner, { backgroundColor: colors.selected }]}>
          <InfoBadge icon="speed" tone="info" label={t('checkoutConfirmationPending')} />
        </View>
      )}

      {issue && !checkingOrder && (
        <MotionCard>
          <View style={styles.alertBanner}>
            <InfoBadge icon="warning" tone="warning" label={t('expiredQuoteBadge')} />
            <Text style={[styles.strong, { color: colors.warning }]}>
              {t(issue === 'QUOTE_EXPIRED' ? 'checkoutQuoteExpired' : 'checkoutCartChanged')}
            </Text>
          </View>
          <View style={[styles.card, { marginTop: 12 }]}>
            <Copy strong>
              {isolate(quote.snapshot.supplierName)} ·{' '}
              {t('basketCounts', {
                items: number(lines.length),
                packs: number(lines.reduce((sum, item) => sum + item.packs, 0)),
              })}
            </Copy>
            <View style={styles.spread}>
              <Copy muted>{t('expiredQuotePreviousTotal')}</Copy>
              <Text style={[styles.strong, styles.muted]}>{isolate(amount(totals.totalMinor))}</Text>
            </View>
          </View>
        </MotionCard>
      )}

      {showPrice && (
        <>
          <View style={styles.card}>
            <Text style={[styles.strong, styles.muted, { fontSize: 12 }]}>{t('checkoutStepAddress')}</Text>
            <DetailRow
              icon="map"
              title={isolate(address.label)}
              subtitle={`${isolate(address.details)} · ${isolate(quote.snapshot.supplierName)}`}
            />
          </View>

          <View style={styles.card}>
            <Text style={[styles.strong, styles.muted, { fontSize: 12 }]}>{t('checkoutStepPayment')}</Text>
            <View style={styles.spread}>
              <View style={styles.row}>
                <AppIcon name="cash" color={colors.warning} />
                <Text style={[styles.strong, { color: colors.ink }]}>{t('dueOnDelivery')}</Text>
              </View>
              <InfoBadge icon="cash" tone="warning" label={t('cashOnDelivery')} />
            </View>
          </View>

          <View style={styles.card}>
            <Text style={[styles.strong, styles.muted, { fontSize: 12 }]}>{t('checkoutStepSummary')}</Text>
            {lines.map((line) => (
              <View key={line.offerId} style={styles.inset}>
                <Copy strong>{isolate(line.productName)}</Copy>
                <Copy muted>
                  {t('basketLine', {
                    variant: line.variantName,
                    packs: number(line.packs),
                    unit: unit(line.saleUnit, line.packs),
                    count: number(line.unitsPerPack),
                  })}
                </Copy>
                <MoneyRow
                  label={
                    t('quoteLine', { packs: number(line.packs), price: amount(line.unitPriceMinor) }) +
                    ' · ' +
                    t(line.taxIncluded ? 'taxIncluded' : 'beforeTax')
                  }
                  value={line.listedMinor}
                />
              </View>
            ))}
            <View style={styles.rule} />
            <MoneyRow label={t('goodsLabel')} value={totals.merchandiseMinor} />
            <MoneyRow label={t('taxLabel')} value={totals.taxMinor} />
            {totals.discountMinor > 0 && <MoneyRow label={t('discountLabel')} value={-totals.discountMinor} />}
            <MoneyRow label={t('shippingLabel', { days: dayCount(terms.deliveryDays) })} value={totals.shippingMinor} />
            <View style={styles.rule} />
            <View style={styles.spread} accessible>
              <Copy strong>{t('receiptPayable')}</Copy>
              <Text style={[styles.price, { color: colors.primary }]}>{isolate(amount(totals.totalMinor))}</Text>
            </View>
            <Copy muted>{t('expires', { date: date(quote.expiresAt) })}</Copy>
          </View>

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
        <StickyBar
          label={t('receiptPayable')}
          value={isolate(amount(totals.totalMinor))}
          ctaLabel={checkingOrder ? t('checkoutRetryConfirmation') : t('confirmOrder')}
          ctaIcon="check"
          busy={busy}
          onPress={onConfirm}
        />
      )}
      <Button icon="back" light label={t('backToCart')} disabled={busy || checkingOrder} onPress={onBack} />
    </>
  );
}
