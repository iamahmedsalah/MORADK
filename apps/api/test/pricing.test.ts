import assert from 'node:assert/strict';
import { test } from 'node:test';

import { HttpException } from '@nestjs/common';

import { priceLine, priceOrder, type PriceOffer } from '../src/pricing.js';

const offer: PriceOffer = {
  id: 'oil',
  version: 2,
  minimumPacks: 2,
  incrementPacks: 2,
  unitsPerPack: 12,
  taxBasisPoints: 1400,
  taxIncluded: true,
  tiers: [
    { fromPacks: 2, unitPriceMinor: 11400 },
    { fromPacks: 6, unitPriceMinor: 10800 },
  ],
};
const delivery = { minimumSubtotalMinor: 20000, shippingMinor: 3200, freeShippingFromMinor: 60000, deliveryDays: 2 };

void test('carton count, price tier and included tax are calculated independently', () => {
  const line = priceLine(offer, 6);
  assert.equal(line.totalBaseUnits, 72);
  assert.equal(line.tierFromPacks, 6);
  assert.equal(line.unitPriceMinor, 10800);
  assert.equal(line.taxMinor, 7958);
  assert.equal(line.merchandiseMinor, 56842);
  assert.equal(line.totalMinor, 64800);
  assert.equal(priceOrder([line], delivery).shippingMinor, 0);
});

void test('exclusive tax rounds half up per line and shipping applies once', () => {
  const line = priceLine(
    { ...offer, taxIncluded: false, taxBasisPoints: 500, tiers: [{ fromPacks: 2, unitPriceMinor: 10005 }] },
    2,
  );
  assert.equal(line.taxMinor, 1001);
  assert.deepEqual(priceOrder([line, line], delivery), {
    currency: 'EGP',
    listedMinor: 40020,
    merchandiseMinor: 40020,
    taxMinor: 2002,
    shippingMinor: 3200,
    discountMinor: 0,
    totalMinor: 45222,
  });
});

void test('minimum quantities, increments, unavailable tiers and supplier minimums are enforced', () => {
  const code = (expected: string) => (error: unknown) =>
    error instanceof HttpException && (error.getResponse() as { code: string }).code === expected;
  assert.throws(() => priceLine(offer, 1), code('INVALID_PACK_QUANTITY'));
  assert.throws(() => priceLine(offer, 3), code('INVALID_PACK_QUANTITY'));
  assert.throws(() => priceLine({ ...offer, tiers: [] }, 2), code('PRICE_UNAVAILABLE'));
  assert.throws(
    () => priceOrder([priceLine(offer, 2)], { ...delivery, minimumSubtotalMinor: 25000 }),
    code('SUPPLIER_MINIMUM_NOT_MET'),
  );
});
