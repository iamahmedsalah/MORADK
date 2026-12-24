import { useState } from 'react';
import { Text, View, Pressable } from 'react-native';

import { DeliveredTotal, DetailRow, MoneyRow } from './commerce-ui';
import { activeChoice, comparisonGroups, minor, type ComparisonResult, type Strategy } from './comparison';
import { AppIcon } from './icons';
import { isolate, useLocale } from './locale';
import { MotionCard } from './motion';
import { OfferSheet } from './offer-sheet';
import { useTheme } from './theme';
import { Button, Copy, InfoBadge } from './ui';

const symbols = { lowest_total_cost: 'price', fastest: 'speed', balanced: 'compare' } as const;
const labels = {
  lowest_total_cost: 'byCost',
  fastest: 'bySpeed',
  balanced: 'byBalance',
  best_combination: 'bySplit',
} as const;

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

  const [priority, setPriority] = useState<Strategy>();
  const [details, setDetails] = useState(false);
  const { offers, unavailable } = comparisonGroups(results);
  const option = activeChoice(results, priority ?? selected);
  const group = offers.find((o) => option && o.choices.includes(option));
  const supplier = option?.items[0]?.supplierName ?? '';
  const split = unavailable.find((r) => r.strategy === 'best_combination');
  const tied =
    group?.choices.some((c) => c.strategy === 'fastest') &&
    group.choices.some((c) => c.strategy === 'lowest_total_cost');
  const weights = results.find((r) => r.strategy === 'balanced');
  const failed = unavailable.filter((r) => r.strategy !== 'best_combination');
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.sectionHeading}>
        {t('basketPriorities')}
      </Text>
      <View style={styles.productGrid}>
        {results.map((result) => {
          const chosen = option?.strategy === result.strategy;
          return (
            <Pressable
              key={result.strategy}
              accessibilityRole="button"
              accessibilityState={{ selected: chosen, disabled: !result.available || !!pending }}
              disabled={!result.available || !!pending}
              onPress={() => {
                if (result.available) setPriority(result.strategy);
              }}
              style={({ pressed }) => [
                styles.inset,
                { flexGrow: 1, flexBasis: '45%', minWidth: 114, gap: 4, padding: 10 },
                chosen && { backgroundColor: colors.selected, borderColor: colors.primary },
                pressed && styles.buttonPressed,
              ]}
            >
              <View style={styles.row}>
                <AppIcon
                  name={
                    result.available
                      ? symbols[result.strategy]
                      : result.strategy === 'best_combination'
                        ? 'store'
                        : 'warning'
                  }
                  size={17}
                  color={chosen ? colors.primary : colors.muted}
                />
                <Text style={[styles.strong, { fontSize: 14, flexShrink: 1 }]}>{t(labels[result.strategy])}</Text>
              </View>
              <Text style={[styles.text, styles.muted, { fontSize: 13 }]}>
                {result.available
                  ? result.strategy === 'fastest'
                    ? dayCount(result.deliveryDays)
                    : isolate(amount(minor(result.totalCost)))
                  : t('strategyUnavailable')}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {option && group && (
        <MotionCard key={option.strategy}>
          <View style={{ gap: 10 }}>
            <View style={styles.rule} />
            <View style={styles.row}>
              <InfoBadge
                icon={symbols[option.strategy]}
                tone="good"
                label={t(tied ? 'sameWinner' : option.strategy === 'balanced' ? 'rankedChoice' : option.strategy)}
              />
            </View>
            <Text style={styles.sectionHeading}>{isolate(supplier)}</Text>
            <DeliveredTotal value={minor(option.totalCost)} />
            <MoneyRow
              label={t('shippingLabel', { days: dayCount(option.deliveryDays) })}
              value={minor(option.deliveryCost)}
            />
            {group.extra > 0 && <Copy muted>{t('extraCost', { amount: amount(group.extra) })}</Copy>}
            {group.earlier > 0 && <Copy strong>{t('earlierDelivery', { days: dayCount(group.earlier) })}</Copy>}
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

            {!selected && (
              <Button
                icon="check"
                label={t('chooseNamedStrategy', { strategy: t(labels[option.strategy]) })}
                busy={pending === option.strategy}
                disabled={disabled}
                onPress={() => onChoose(option.strategy)}
              />
            )}
            <Copy muted>{t('basketPreferenceOnly')}</Copy>
          </View>
        </MotionCard>
      )}
      {selected && (
        <View accessibilityLiveRegion="polite" style={styles.inset}>
          <Copy strong>{t('checkoutSavedStrategy', { strategy: t(selected) })}</Copy>
          <Copy>{t('strategySaved')}</Copy>
        </View>
      )}
      {[...new Set(failed.map((r) => r.unavailableReason))].map((reason) => (
        <Copy key={reason} muted>
          {t(reason)}
        </Copy>
      ))}
      {split && <Copy muted>{t(split.unavailableReason)}</Copy>}
      <Button
        light
        icon={details ? 'collapse' : 'expand'}
        expanded={details}
        label={t('howRanked')}
        onPress={() => setDetails(!details)}
      />
      {details && (
        <MotionCard>
          <View style={styles.inset}>
            <Copy>{t('eligibilityStep')}</Copy>
            <Copy>{t('costStep')}</Copy>
            <Copy>{t('rankStep')}</Copy>
            {weights?.available && weights.rankingWeights && (
              <Copy muted>
                {t('basketRankingWeights', {
                  cost: percent(weights.rankingWeights.costWeightBps / 10000),
                  delivery: percent(weights.rankingWeights.deliveryWeightBps / 10000),
                })}
              </Copy>
            )}
            {split && (
              <>
                <Copy>{t('splitStep')}</Copy>
                <Copy muted>{t(split.unavailableReason)}</Copy>
              </>
            )}
          </View>
        </MotionCard>
      )}
    </View>
  );
}
