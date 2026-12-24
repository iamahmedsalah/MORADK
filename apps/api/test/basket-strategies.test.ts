import assert from 'node:assert/strict';
import { test } from 'node:test';

import { basketStrategies } from '../src/basket-strategies.js';

void test('fastest strategy searches beyond the ten cheapest preview options', () => {
  const generatedAt = new Date('2026-12-03T08:00:00Z');
  const expiresAt = new Date('2026-12-03T09:00:00Z');
  const options = Array.from({ length: 12 }, (_, index) => {
    const totalMinor = 10000 + index * 100;
    return {
      supplierId: String(index),
      supplierName: 'Synthetic supplier',
      deliveryDays: index >= 10 ? 1 : 2,
      expiresAt,
      lines: [],
      totals: {
        currency: 'EGP' as const,
        listedMinor: totalMinor,
        merchandiseMinor: totalMinor,
        taxMinor: 0,
        shippingMinor: 0,
        discountMinor: 0,
        totalMinor,
      },
    };
  });
  const { results } = basketStrategies(
    {
      addressId: 'synthetic-address',
      zoneCode: 'synthetic-zone',
      cartRevision: 1,
      generatedAt,
      availabilityPromise: 'supplier_confirmation',
      options,
    },
    false,
  );
  const [cheapest, fastest] = results;
  assert.ok(cheapest.available && fastest.available);
  assert.equal(cheapest.totalCost, '100.00');
  assert.equal(fastest.totalCost, '110.00');
  assert.equal(fastest.deliveryDays, 1);
});

void test('weighted ranking changes with explicit policy and leaves equal criteria tied', () => {
  const generatedAt = new Date('2026-12-03T08:00:00Z');
  const expiresAt = new Date('2026-12-03T09:00:00Z');
  const option = (totalMinor: number, deliveryDays: number) => ({
    supplierId: String(totalMinor),
    supplierName: 'Synthetic supplier',
    deliveryDays,
    expiresAt,
    lines: [],
    totals: {
      currency: 'EGP' as const,
      listedMinor: totalMinor,
      merchandiseMinor: totalMinor,
      taxMinor: 0,
      shippingMinor: 0,
      discountMinor: 0,
      totalMinor,
    },
  });
  const basket = {
    addressId: 'synthetic-address',
    zoneCode: 'synthetic-zone',
    cartRevision: 1,
    generatedAt,
    availabilityPromise: 'supplier_confirmation' as const,
    options: [option(10000, 3), option(12000, 1)],
  };
  assert.deepEqual(
    basketStrategies(basket, true).results.slice(0, 3),
    basketStrategies(basket, false).results.slice(0, 3),
  );
  assert.deepEqual(basketStrategies({ ...basket, options: [] }, true).results[3], {
    strategy: 'best_combination',
    available: false,
    unavailableReason: 'OPTIMIZATION_UNAVAILABLE',
  });
  const rank = (costWeightBps: number) =>
    basketStrategies(basket, false, undefined, {
      version: 'test-v1',
      costWeightBps,
      deliveryWeightBps: 10000 - costWeightBps,
    }).results[2];
  const lowerCost = rank(8000);
  const faster = rank(2000);
  const tie = rank(5000);
  assert.ok(lowerCost.available && faster.available && tie.available);
  assert.equal(lowerCost.totalCost, '100.00');
  assert.equal(faster.totalCost, '120.00');
  assert.equal(tie.totalCost, '100.00');
  assert.equal(faster.rankingMethod, 'weighted');
  assert.equal(faster.fallbackUsed, true);
  assert.equal(faster.snapshotExpiresAt, '2026-12-03T08:10:00.000Z');
  basket.options[1].deliveryDays = 3;
  const constantDelivery = rank(2000);
  assert.ok(constantDelivery.available);
  assert.equal(constantDelivery.totalCost, '100.00');
});
