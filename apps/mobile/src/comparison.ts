import type { BasketRecommendation } from '@moradk/api-client';

type Result = BasketRecommendation['results'][number];
type Winner = Extract<Result, { available: true }>;
export type Strategy = Winner['strategy'];
export type Choice = Pick<Winner, 'strategy' | 'totalCost' | 'totalProductCost' | 'deliveryCost' | 'deliveryDays'> & {
  available: true;
  rankingWeights?: { costWeightBps: number; deliveryWeightBps: number };
  items: Pick<
    Winner['items'][number],
    | 'supplierId'
    | 'supplierName'
    | 'offerId'
    | 'offerVersion'
    | 'packs'
    | 'productName'
    | 'variantName'
    | 'saleUnit'
    | 'unitsPerPack'
    | 'lineTotal'
  >[];
};
export type ComparisonResult = Choice | Extract<Result, { available: false }>;
export const minor = (value: string) => Number(value.replace('.', ''));

export function comparisonGroups(results: ComparisonResult[]) {
  const groups = new Map<string, Choice[]>();
  const unavailable = [];
  for (const result of results) {
    if (!result.available) {
      if (result.strategy !== 'best_combination') unavailable.push(result);
      continue;
    }
    const lines = [...result.items]
      .sort((a, b) => a.offerId.localeCompare(b.offerId))
      .map((i) => [i.supplierId, i.offerId, i.offerVersion, i.packs, i.lineTotal]);
    const key = JSON.stringify([result.totalCost, result.deliveryCost, result.deliveryDays, lines]);
    const group = groups.get(key) ?? [];
    group.push(result);
    groups.set(key, group);
  }
  const baseline = results.find((r) => r.available && r.strategy === 'lowest_total_cost');
  return {
    unavailable,
    offers: [...groups.values()].map((choices) => ({
      choices,
      extra: baseline?.available ? minor(choices[0].totalCost) - minor(baseline.totalCost) : 0,
      earlier: baseline?.available ? baseline.deliveryDays - choices[0].deliveryDays : 0,
    })),
  };
}
