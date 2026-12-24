import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compareShadow } from '../src/allocation-shadow.js';
import { compareAllocations, evaluateAllocation } from '../src/allocation.js';
import { priceLine } from '../src/pricing.js';

const now = new Date('2026-12-15T10:00:00Z');
function candidate(supplierId: string, requestedOfferId: string, price: number) {
  const id = supplierId + requestedOfferId;
  return {
    supplierId,
    supplierName: supplierId,
    counted: true,
    requestedOfferId,
    expiresAt: new Date(now.getTime() + 60000),
    terms: {
      minimumSubtotalMinor: 10000,
      shippingMinor: supplierId === 'A' ? 3000 : 2000,
      freeShippingFromMinor: null,
      deliveryDays: supplierId === 'A' ? 2 : 1,
    },
    line: {
      ...priceLine(
        {
          id,
          version: 1,
          minimumPacks: 1,
          incrementPacks: 1,
          unitsPerPack: 1,
          taxBasisPoints: 1400,
          taxIncluded: true,
          tiers: [{ fromPacks: 1, unitPriceMinor: price }],
        },
        1,
      ),
      productId: requestedOfferId,
      productName: requestedOfferId,
      variantId: requestedOfferId,
      variantName: requestedOfferId,
      baseUnit: 'kg',
      baseSize: '1',
      saleUnit: 'carton',
    },
  };
}
const input = {
  addressId: 'fixture',
  cartRevision: 1,
  zoneCode: 'sample',
  generatedAt: now,
  lineCount: 2,
  candidates: [
    candidate('A', 'oil', 30000),
    candidate('A', 'rice', 20000),
    candidate('B', 'oil', 38000),
    candidate('B', 'rice', 15000),
  ],
};
const assign = (oil: string, rice: string) => [
  { requestedOfferId: 'oil', offerId: oil + 'oil' },
  { requestedOfferId: 'rice', offerId: rice + 'rice' },
];
void test('allocation prices each shipment once, ranks cost before trips and uses the last delivery', () => {
  const single = evaluateAllocation(input, assign('A', 'A'), now);
  const split = evaluateAllocation(input, assign('A', 'B'), now);
  const fast = evaluateAllocation(input, assign('B', 'B'), now);
  assert.ok(single && split && fast);
  assert.deepEqual([single.totalMinor, split.totalMinor, fast.totalMinor], [53000, 50000, 55000]);
  assert.deepEqual(
    split.shipments.map((s) => s.totals.totalMinor),
    [33000, 17000],
  );
  assert.equal(split.deliveryDays, 2);
  assert.ok(compareAllocations(split, single) < 0);
  assert.ok(compareAllocations(single, { ...split, totalMinor: 53000 }) < 0);
  assert.ok(compareAllocations({ ...fast, totalMinor: 53000 }, single) < 0);
});
void test('allocation rejects mismatched lines, expired candidates and third suppliers', () => {
  assert.equal(evaluateAllocation(input, assign('A', 'B'), input.candidates[0].expiresAt), null);
  assert.equal(
    evaluateAllocation(
      input,
      [
        { requestedOfferId: 'oil', offerId: 'Arice' },
        { requestedOfferId: 'rice', offerId: 'Boil' },
      ],
      now,
    ),
    null,
  );
  const third = candidate('C', 'tea', 12000);
  assert.equal(
    evaluateAllocation(
      { ...input, lineCount: 3, candidates: [...input.candidates, third] },
      [...assign('A', 'B'), { requestedOfferId: 'tea', offerId: 'Ctea' }],
      now,
    ),
    null,
  );
});

void test('shadow accepts only optimal whole lines and falls back on invalid proposals or service failure', async () => {
  const snapshot = {
    ...input,
    candidates: input.candidates.map((c) => ({ ...c, expiresAt: new Date(Date.now() + 60000) })),
  };
  const match = await compareShadow(snapshot, 4101, async (_url, init) => {
    assert.ok(typeof init?.body === 'string');
    const body = JSON.parse(init.body) as Record<string, unknown>;
    assert.deepEqual(Object.keys(body).sort(), ['lines', 'options', 'suppliers', 'version']);
    assert.doesNotMatch(init.body, /oil|rice|fixture|supplierId/);
    return Response.json({ status: 'optimal', indices: [0, 3] });
  });
  assert.equal(match.outcome, 'agree');
  assert.equal(match.plan?.totalMinor, 50000);
  for (const result of [
    { status: 'optimal', indices: [0, 0] },
    { status: 'optimal', indices: [0, 1] },
    { status: 'infeasible' },
    { status: 'unavailable' },
    null,
  ]) {
    const answer = await compareShadow(snapshot, 4101, async () => {
      if (!result) throw Error('offline');
      return Response.json(result);
    });
    assert.equal(answer.fallbackUsed, true);
    assert.equal(answer.plan?.totalMinor, 50000);
  }
  const missing = await compareShadow(
    { ...snapshot, candidates: snapshot.candidates.map((c) => ({ ...c, counted: false })) },
    4101,
  );
  assert.equal(missing.outcome, 'outside_domain');
});
