import { spawnSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

import { z } from 'zod';

import { pickFastest, weightedPick } from './basket-strategies.js';

const label = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/);
const candidate = z.strictObject({
  id: label,
  totalMinor: z.number().int().nonnegative(),
  deliveryDays: z.number().int().min(1).max(60),
});
const evaluation = z.strictObject({
  costWeightsBps: z.array(z.number().int().min(1).max(9999)).min(1).max(10),
  baskets: z
    .array(
      z.strictObject({
        id: label,
        candidates: z.array(candidate).min(2).max(100),
      }),
    )
    .min(1)
    .max(200),
});
const pythonResult = z.array(
  z.strictObject({
    algorithmVersion: z.literal('single-supplier-topsis-v1'),
    selectedIndex: z.number().int().nonnegative(),
  }),
);
type Candidate = z.infer<typeof candidate>;
type RankingRequest = {
  criteriaVersion: 'single-supplier-cost-delivery-v1';
  costWeightBps: number;
  deliveryWeightBps: number;
  candidates: Omit<Candidate, 'id'>[];
};

const syntheticBaskets = [
  [
    'weekly-restock',
    [
      [325000, 3],
      [342000, 2],
      [375000, 1],
    ],
  ],
  [
    'urgent-stockout',
    [
      [284000, 5],
      [301000, 3],
      [325000, 1],
    ],
  ],
  [
    'equal-delivery',
    [
      [220000, 2],
      [237000, 2],
      [241000, 2],
    ],
  ],
  [
    'equal-total',
    [
      [162000, 1],
      [162000, 3],
      [162000, 5],
    ],
  ],
  [
    'two-supplier-tradeoff',
    [
      [99000, 3],
      [105000, 1],
    ],
  ],
  [
    'equal-metrics',
    [
      [180000, 2],
      [180000, 2],
    ],
  ],
  [
    'slow-outlier',
    [
      [400000, 4],
      [580000, 2],
      [750000, 1],
      [850000, 12],
    ],
  ],
  [
    'narrow-price-gap',
    [
      [500000, 6],
      [503000, 3],
      [506000, 2],
      [509000, 1],
    ],
  ],
] as const;

const syntheticInput = {
  costWeightsBps: [4000, 5000, 7000],
  baskets: syntheticBaskets.map(([id, options]) => ({
    id,
    candidates: options.map(([totalMinor, deliveryDays], index) => ({
      id: `supplier-${index + 1}`,
      totalMinor,
      deliveryDays,
    })),
  })),
};

export function evaluateBasketRanking(input: unknown, rankWithTopsis: (requests: RankingRequest[]) => unknown) {
  const parsed = evaluation.safeParse(input);
  if (!parsed.success)
    throw new Error(
      'Invalid ranking dataset. Use anonymous basket and supplier IDs, integer piastres, and delivery days.',
    );
  const { baskets, costWeightsBps } = parsed.data;
  if (
    new Set(costWeightsBps).size !== costWeightsBps.length ||
    new Set(baskets.map(({ id }) => id)).size !== baskets.length
  )
    throw new Error('Basket IDs and cost weights must be unique.');

  const rankedBaskets = baskets.map(({ id, candidates }) => {
    if (new Set(candidates.map((option) => option.id)).size !== candidates.length)
      throw new Error('Supplier IDs must be unique within each basket.');
    const sorted = [...candidates].sort(
      (a, b) => a.totalMinor - b.totalMinor || a.deliveryDays - b.deliveryDays || a.id.localeCompare(b.id),
    );
    const weightedOptions = sorted.map((option) => ({ ...option, totals: { totalMinor: option.totalMinor } }));
    const fastest = pickFastest(weightedOptions);
    if (!fastest) throw new Error('A ranking basket must have eligible suppliers.');
    return { id, sorted, weightedOptions, fastest, cheapest: sorted[0] };
  });

  const cases = costWeightsBps.flatMap((costWeightBps) =>
    rankedBaskets.map((basket) => {
      const policy = { version: 'offline-evaluation-v1', costWeightBps, deliveryWeightBps: 10000 - costWeightBps };
      const request: RankingRequest = {
        criteriaVersion: 'single-supplier-cost-delivery-v1',
        costWeightBps,
        deliveryWeightBps: policy.deliveryWeightBps,
        candidates: basket.sorted.map(({ totalMinor, deliveryDays }) => ({ totalMinor, deliveryDays })),
      };
      return { basket, request, weighted: weightedPick(basket.weightedOptions, basket.fastest, policy) };
    }),
  );
  const python = pythonResult.safeParse(rankWithTopsis(cases.map(({ request }) => request)));
  if (!python.success || python.data.length !== cases.length)
    throw new Error('The TOPSIS evaluator returned an invalid response.');

  const reports = costWeightsBps.map((costWeightBps, policyIndex) => {
    const start = policyIndex * rankedBaskets.length;
    const comparisons = cases.slice(start, start + rankedBaskets.length).map(({ basket, weighted }, index) => {
      const topsis = basket.sorted[python.data[start + index].selectedIndex];
      if (!topsis) throw new Error('The TOPSIS evaluator selected an out-of-range supplier.');
      const premium = (option: Candidate) => option.totalMinor - basket.cheapest.totalMinor;
      const slower = (option: Candidate) => option.deliveryDays - basket.fastest.deliveryDays;
      return {
        basketId: basket.id,
        agree: weighted.id === topsis.id,
        weightedPremiumMinor: premium(weighted),
        topsisPremiumMinor: premium(topsis),
        weightedDaysAboveFastest: slower(weighted),
        topsisDaysAboveFastest: slower(topsis),
        topsisVsWeightedCostMinor: topsis.totalMinor - weighted.totalMinor,
        topsisVsWeightedDays: topsis.deliveryDays - weighted.deliveryDays,
      };
    });
    return {
      costWeightBps,
      deliveryWeightBps: 10000 - costWeightBps,
      agreementCount: comparisons.filter(({ agree }) => agree).length,
      maximumPremiumAboveCheapestMinor: {
        weighted: Math.max(...comparisons.map(({ weightedPremiumMinor }) => weightedPremiumMinor)),
        topsis: Math.max(...comparisons.map(({ topsisPremiumMinor }) => topsisPremiumMinor)),
      },
      maximumDaysAboveFastest: {
        weighted: Math.max(...comparisons.map(({ weightedDaysAboveFastest }) => weightedDaysAboveFastest)),
        topsis: Math.max(...comparisons.map(({ topsisDaysAboveFastest }) => topsisDaysAboveFastest)),
      },
      disagreements: comparisons
        .filter(({ agree }) => !agree)
        .map(({ basketId, topsisVsWeightedCostMinor, topsisVsWeightedDays }) => ({
          basketId,
          topsisVsWeightedCostMinor,
          topsisVsWeightedDays,
        })),
    };
  });
  return { basketCount: baskets.length, reports };
}

function rankWithTopsis(requests: RankingRequest[]) {
  const result = spawnSync(
    'uv',
    [
      'run',
      '--project',
      'apps/ranking',
      '--cache-dir',
      'apps/ranking/.uv-cache',
      '--locked',
      '--offline',
      'python',
      'apps/ranking/evaluate.py',
    ],
    {
      cwd: resolve(__dirname, '../../../..'),
      input: JSON.stringify(requests),
      encoding: 'utf8',
      timeout: 30000,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
    },
  );
  if (result.status !== 0)
    throw new Error(
      'Could not run the offline Python ranking environment. Install the locked ranking dependencies and retry.',
    );
  return JSON.parse(result.stdout) as unknown;
}

function readDataset(path: string) {
  try {
    const file = statSync(path);
    if (!file.isFile() || file.size > 2 * 1024 * 1024) throw new Error();
    return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')) as unknown;
  } catch {
    throw new Error('Provide a valid JSON ranking dataset of at most 2 MB.');
  }
}

if (require.main === module) {
  try {
    const [path, ...rest] = process.argv.slice(2);
    if (rest.length || path?.startsWith('-')) throw new Error('Usage: pnpm recommendations:evaluate [dataset.json]');
    const report = evaluateBasketRanking(path ? readDataset(path) : syntheticInput, rankWithTopsis);
    console.log(JSON.stringify({ dataSource: path ? 'provided' : 'synthetic', ...report }, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Ranking evaluation failed.');
    process.exitCode = 1;
  }
}
