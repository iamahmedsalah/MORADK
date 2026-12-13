import assert from 'node:assert/strict';
import { test } from 'node:test';

import { evaluateBasketRanking } from '../src/recommendation-evaluation.js';

const expensiveFast = { id: 'fast', totalMinor: 120000, deliveryDays: 1 };
const cheapSlow = { id: 'cheap', totalMinor: 100000, deliveryDays: 3 };
const input = { costWeightsBps: [7000, 4000], baskets: [{ id: 'case-1', candidates: [expensiveFast, cheapSlow] }] };
const result = { algorithmVersion: 'single-supplier-topsis-v1', selectedIndex: 1 };

void test('ranking evaluation uses the same deterministic candidate order and reports price and delivery deltas', () => {
  const report = evaluateBasketRanking(input, (requests) => {
    assert.deepEqual(
      requests.map(({ costWeightBps, deliveryWeightBps }) => [costWeightBps, deliveryWeightBps]),
      [
        [7000, 3000],
        [4000, 6000],
      ],
    );
    assert.deepEqual(requests[0].candidates, [
      { totalMinor: 100000, deliveryDays: 3 },
      { totalMinor: 120000, deliveryDays: 1 },
    ]);
    return [result, result];
  });
  assert.equal(report.basketCount, 1);
  assert.equal(report.reports[0].agreementCount, 0);
  assert.deepEqual(report.reports[0].disagreements, [
    {
      basketId: 'case-1',
      topsisVsWeightedCostMinor: 20000,
      topsisVsWeightedDays: -2,
    },
  ]);
  assert.equal(report.reports[1].agreementCount, 1);
});

void test('ranking evaluation rejects duplicate suppliers and incomplete or out-of-range results', () => {
  assert.throws(
    () =>
      evaluateBasketRanking(
        {
          ...input,
          baskets: [{ id: 'case-1', candidates: [expensiveFast, { ...cheapSlow, id: expensiveFast.id }] }],
        },
        () => [],
      ),
    /Supplier IDs/,
  );
  assert.throws(() => evaluateBasketRanking(input, () => [result]), /invalid response/);
  assert.throws(() => evaluateBasketRanking(input, () => [{ ...result, selectedIndex: 2 }, result]), /out-of-range/);
});
