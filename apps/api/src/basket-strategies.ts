import type { RecommendationRankingPolicy } from '@moradk/runtime-config';

import type { Catalog } from './catalog.js';

export const strategyNames = ['lowest_total_cost', 'fastest', 'balanced', 'best_combination'] as const;
export const strategyUnavailableReasons = [
  'NO_FEASIBLE_SINGLE_SUPPLIER',
  'MULTI_SUPPLIER_DISABLED',
  'OPTIMIZATION_UNAVAILABLE',
  'RANKING_NOT_CONFIGURED',
] as const;

export type Strategy = (typeof strategyNames)[number];
type UnavailableReason = (typeof strategyUnavailableReasons)[number];
type Basket = Awaited<ReturnType<Catalog['eligibleBasketOptions']>>;
type Option = Basket['options'][number];
type RankableOption = Pick<Option, 'deliveryDays'> & { totals: Pick<Option['totals'], 'totalMinor'> };

function egp(minor: number) {
  const value = BigInt(minor);
  return `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
}

function unavailable(strategy: Strategy, unavailableReason: UnavailableReason) {
  return { strategy, available: false as const, unavailableReason };
}

function offerDetails(option: Option, validUntil: number) {
  const { supplierId, supplierName, totals } = option;
  return {
    available: true as const,
    supplierCount: 1 as const,
    deliveryDays: option.deliveryDays,
    snapshotExpiresAt: new Date(Math.min(option.expiresAt.getTime(), validUntil)).toISOString(),
    totalProductCost: egp(totals.totalMinor - totals.shippingMinor),
    deliveryCost: egp(totals.shippingMinor),
    totalCost: egp(totals.totalMinor),
    items: option.lines.map((line) => ({
      supplierId,
      supplierName,
      offerId: line.offerId,
      offerVersion: line.offerVersion,
      productId: line.productId,
      productName: line.productName,
      variantId: line.variantId,
      variantName: line.variantName,
      packs: line.packs,
      unitsPerPack: line.unitsPerPack,
      saleUnit: line.saleUnit,
      listedUnitPrice: egp(line.unitPriceMinor),
      lineTotal: egp(line.totalMinor),
    })),
  };
}

function singleSupplier(strategy: 'lowest_total_cost' | 'fastest', option: Option | undefined, validUntil: number) {
  if (!option) return unavailable(strategy, 'NO_FEASIBLE_SINGLE_SUPPLIER');
  return {
    ...offerDetails(option, validUntil),
    strategy,
    rankingMethod: 'deterministic' as const,
    algorithmVersion: 'single-supplier-v1' as const,
    fallbackUsed: false as const,
    explanation: strategy === 'fastest' ? ('SHORTEST_DELIVERY' as const) : ('LOWEST_DELIVERED_COST' as const),
  };
}

// The catalog supplies ascending cost, delivery and supplier order for deterministic ties.
export function pickFastest<T extends RankableOption>(options: readonly T[]): T | undefined {
  let fastest = options[0];
  for (const option of options) {
    if (option.deliveryDays < fastest.deliveryDays) fastest = option;
  }
  return fastest;
}

export function weightedPick<T extends RankableOption>(
  options: readonly T[],
  fastest: T,
  policy: RecommendationRankingPolicy,
) {
  const lowestCost = options[0].totals.totalMinor;
  const highestCost = options[options.length - 1].totals.totalMinor;
  const shortest = fastest.deliveryDays;
  const longest = options.reduce((max, option) => Math.max(max, option.deliveryDays), shortest);
  const costRange = BigInt(highestCost - lowestCost || 1);
  const deliveryRange = BigInt(longest - shortest || 1);
  const costWeight = BigInt(policy.costWeightBps) * deliveryRange;
  const deliveryWeight = BigInt(policy.deliveryWeightBps) * costRange;
  const penalty = (option: T) =>
    BigInt(option.totals.totalMinor - lowestCost) * costWeight +
    BigInt(option.deliveryDays - shortest) * deliveryWeight;
  return options.reduce((current, option) => (penalty(option) < penalty(current) ? option : current));
}

function balanced(
  options: Option[],
  fastest: Option | undefined,
  validUntil: number,
  policy?: RecommendationRankingPolicy,
) {
  if (!policy) return unavailable('balanced', 'RANKING_NOT_CONFIGURED');
  if (!fastest) return unavailable('balanced', 'NO_FEASIBLE_SINGLE_SUPPLIER');
  return {
    ...offerDetails(weightedPick(options, fastest, policy), validUntil),
    strategy: 'balanced' as const,
    rankingMethod: 'weighted' as const,
    algorithmVersion: 'single-supplier-weighted-v1' as const,
    rankingPolicyVersion: policy.version,
    rankingWeights: { costWeightBps: policy.costWeightBps, deliveryWeightBps: policy.deliveryWeightBps },
    fallbackUsed: true as const,
    explanation: 'WEIGHTED_COST_AND_DELIVERY' as const,
  };
}

export function basketStrategies(
  basket: Basket,
  allowMultipleSuppliers: boolean,
  preselectedStrategy?: Strategy,
  rankingPolicy?: RecommendationRankingPolicy,
) {
  const validUntil = basket.generatedAt.getTime() + 10 * 60_000;
  const fastest = pickFastest(basket.options);
  const results = [
    allowMultipleSuppliers
      ? unavailable('lowest_total_cost', 'OPTIMIZATION_UNAVAILABLE')
      : singleSupplier('lowest_total_cost', basket.options[0], validUntil),
    allowMultipleSuppliers
      ? unavailable('fastest', 'OPTIMIZATION_UNAVAILABLE')
      : singleSupplier('fastest', fastest, validUntil),
    balanced(basket.options, fastest, validUntil, rankingPolicy),
    unavailable('best_combination', allowMultipleSuppliers ? 'OPTIMIZATION_UNAVAILABLE' : 'MULTI_SUPPLIER_DISABLED'),
  ];
  const expiries = results.flatMap((result) => (result.available ? [result.snapshotExpiresAt] : []));
  return {
    addressId: basket.addressId,
    cartRevision: basket.cartRevision,
    generatedAt: basket.generatedAt.toISOString(),
    snapshotExpiresAt: expiries.sort()[0] ?? null,
    currency: 'EGP' as const,
    availabilityPromise: basket.availabilityPromise,
    allowMultipleSuppliers,
    preselectedStrategy: preselectedStrategy ?? null,
    results,
  };
}
