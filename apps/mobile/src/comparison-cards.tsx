import { Text, View } from 'react-native';

import { DeliveredTotal, MoneyRow, DetailRow } from './commerce-ui';
import { comparisonGroups, minor, type ComparisonResult, type Strategy } from './comparison';
import { AppIcon } from './icons';
import { isolate, useLocale } from './locale';
import { OfferSheet } from './offer-sheet';
import { useTheme } from './theme';
import { Button, Copy, InfoBadge } from './ui';

const symbols = { lowest_total_cost: 'price', fastest: 'speed', balanced: 'compare' } as const;

export function ComparisonCards({
  results,
  selected,
  pending,
  disabled,
  onChoose,
}: {
  results: ComparisonResult[];
  selected?: ComparisonResult['strategy'];
  pending?: ComparisonResult['strategy'];
  disabled?: boolean;
  onChoose: (strategy: Strategy) => void;
}) {
  const { t, amount, dayCount, percent, number, unit } = useLocale();
  const { styles, colors } = useTheme();

  const { offers, unavailable } = comparisonGroups(results);
  const lines = offers[0]?.choices[0].items;
  return (
    <>
      {lines && (
        <>
          <View style={styles.row}>
            <AppIcon name="pack" color={colors.primary} />
            <Copy strong>
              {t('basketCounts', {
                items: number(lines.length),
                packs: number(lines.reduce((n, i) => n + i.packs, 0)),
              })}
            </Copy>
          </View>
          <Copy muted>{t('basketPreferenceOnly')}</Copy>
        </>
      )}
      {offers.map(({ choices, extra, earlier }) => {
        const option = choices[0];

        const saved = choices.some((c) => c.strategy === selected);
        const supplier = option.items[0]?.supplierName ?? '';
        return (
          <View key={option.strategy} style={[styles.card, saved && { borderColor: colors.good, borderWidth: 2 }]}>
            <View style={styles.row}>
              {choices.map(({ strategy }) => (
                <InfoBadge key={strategy} icon={symbols[strategy]} label={t(strategy)} />
              ))}
            </View>
            <Copy strong>{isolate(supplier)}</Copy>
            <Text style={styles.price}>{amount(minor(option.totalCost))}</Text>
            <View style={styles.screenHeader}>
              <AppIcon name="delivery" color={colors.primary} />
              <View style={styles.headerTitle}>
                <Copy>
                  {t('delivery', { amount: amount(minor(option.deliveryCost)), days: dayCount(option.deliveryDays) })}
                </Copy>
              </View>
            </View>
            {extra > 0 && <Copy muted>{t('extraCost', { amount: amount(extra) })}</Copy>}
            {earlier > 0 && <Copy strong>{t('earlierDelivery', { days: dayCount(earlier) })}</Copy>}
            {choices.map(
              ({ strategy, rankingWeights: w }) =>
                w && (
                  <Copy key={strategy} muted>
                    {t('basketRankingWeights', {
                      cost: percent(w.costWeightBps / 10000),
                      delivery: percent(w.deliveryWeightBps / 10000),
                    })}
                  </Copy>
                ),
            )}
            <OfferSheet supplier={supplier}>
              {option.items.map((i) => (
                <View key={i.offerId} style={styles.inset}>
                  <DetailRow
                    icon="pack"
                    title={isolate(i.productName)}
                    subtitle={isolate(i.variantName) + ' · ' + t('catalogPack', { count: number(i.unitsPerPack) })}
                  />
                  <MoneyRow label={number(i.packs) + ' × ' + unit(i.saleUnit, i.packs)} value={minor(i.lineTotal)} />
                </View>
              ))}
              <MoneyRow label={t('goodsTaxedLabel')} value={minor(option.totalProductCost)} />
              <MoneyRow
                label={t('shippingLabel', { days: dayCount(option.deliveryDays) })}
                value={minor(option.deliveryCost)}
              />
              <DeliveredTotal value={minor(option.totalCost)} />
              <Copy muted>{t('availability')}</Copy>
            </OfferSheet>
            {saved && selected && (
              <View accessibilityLiveRegion="polite">
                <Copy strong>{t(selected)}</Copy>
                <Copy>{t('strategySaved')}</Copy>
              </View>
            )}
            {!selected &&
              choices.map(({ strategy }) => (
                <Button
                  key={strategy}
                  icon="check"
                  label={
                    choices.length === 1 ? t('chooseStrategy') : t('chooseNamedStrategy', { strategy: t(strategy) })
                  }
                  accessibilityLabel={t('chooseNamedStrategy', { strategy: t(strategy) })}
                  busy={pending === strategy}
                  disabled={disabled}
                  onPress={() => onChoose(strategy)}
                />
              ))}
          </View>
        );
      })}
      {unavailable.map((result) => (
        <View key={result.strategy} style={styles.inset}>
          <View style={styles.row}>
            <AppIcon name="warning" color={colors.warning} />
            <Copy strong>{t(result.strategy)}</Copy>
          </View>
          <Copy muted>{t(result.unavailableReason)}</Copy>
        </View>
      ))}
    </>
  );
}
