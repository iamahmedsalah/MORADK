import type { RecommendationRankingPolicy } from '@moradk/runtime-config';
import { z } from 'zod';

import { log } from './runtime.js';

const algorithmVersion = 'single-supplier-topsis-v1';
const maxCandidates = 100;
const maxConcurrentRequests = 4;
const resultSchema = z.strictObject({
  algorithmVersion: z.literal(algorithmVersion),
  selectedIndex: z.number().int().nonnegative(),
});

type Candidate = { totals: { totalMinor: number }; deliveryDays: number; supplierId: string };
export type TopsisOutcome = 'agree' | 'differ' | 'unavailable' | 'invalid_response' | 'candidate_limit' | 'busy';

export class TopsisShadow {
  private pending = 0;

  constructor(private readonly port: number) {}

  async compare(options: Candidate[], policy: RecommendationRankingPolicy, weightedSupplierId: string) {
    const weightedIndex = options.findIndex(({ supplierId }) => supplierId === weightedSupplierId);
    if (options.length < 2 || weightedIndex < 0) return;

    let outcome: TopsisOutcome;
    if (options.length > maxCandidates) {
      outcome = 'candidate_limit';
    } else if (this.pending >= maxConcurrentRequests) {
      outcome = 'busy';
    } else {
      this.pending += 1;
      try {
        outcome = await this.request(options, policy, weightedIndex);
      } finally {
        this.pending -= 1;
      }
    }
    log('api', 'info', 'recommendations.topsis_shadow', {
      algorithmVersion,
      candidateCount: options.length,
      outcome,
    });
  }

  private async request(
    options: Candidate[],
    { costWeightBps, deliveryWeightBps }: RecommendationRankingPolicy,
    weightedIndex: number,
  ): Promise<TopsisOutcome> {
    try {
      const response = await fetch(`http://127.0.0.1:${this.port}/v1/topsis`, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(750),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          criteriaVersion: 'single-supplier-cost-delivery-v1',
          costWeightBps,
          deliveryWeightBps,
          candidates: options.map(({ totals, deliveryDays }) => ({ totalMinor: totals.totalMinor, deliveryDays })),
        }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        return response.status >= 500 ? 'unavailable' : 'invalid_response';
      }
      const result = resultSchema.safeParse(await response.json());
      if (!result.success || result.data.selectedIndex >= options.length) return 'invalid_response';
      return result.data.selectedIndex === weightedIndex ? 'agree' : 'differ';
    } catch (error) {
      return error instanceof SyntaxError ? 'invalid_response' : 'unavailable';
    }
  }
}
