import assert from 'node:assert/strict';
import test from 'node:test';

import { basketSnapshotError } from '../apps/mobile/src/basket-snapshot.ts';
import {
  checkoutQuoteError,
  compareCheckoutQuote,
  orderConfirmationUncertain,
} from '../apps/mobile/src/checkout-quote.ts';

const snapshot = { addressId: 'dokki-address', cartRevision: 4, snapshotExpiresAt: '2026-12-08T12:10:00Z' };
const expires = Date.parse(snapshot.snapshotExpiresAt);

test('basket strategies reject snapshots from a previous cart revision or delivery address', () => {
  assert.equal(basketSnapshotError(snapshot, snapshot.addressId, 4, expires - 1), undefined);
  assert.equal(basketSnapshotError(snapshot, snapshot.addressId, 5, expires - 1), 'RECOMMENDATION_INPUT_CHANGED');
  assert.equal(basketSnapshotError(snapshot, 'giza-address', 4, expires - 1), 'RECOMMENDATION_INPUT_CHANGED');
});

test('basket strategies hide an expired snapshot at the deadline, including after resuming the app', () => {
  assert.equal(basketSnapshotError(snapshot, snapshot.addressId, 4, expires), 'RECOMMENDATION_EXPIRED');
  assert.equal(basketSnapshotError(snapshot, snapshot.addressId, 4, expires + 5000), 'RECOMMENDATION_EXPIRED');
  assert.equal(
    basketSnapshotError({ ...snapshot, snapshotExpiresAt: null }, snapshot.addressId, 4, expires),
    undefined,
  );
});

test('checkout rejects an expired quote or a changed basket before a first confirmation', () => {
  const quote = {
    cartRevision: snapshot.cartRevision,
    snapshot: { address: { id: snapshot.addressId } },
    expiresAt: snapshot.snapshotExpiresAt,
  };
  assert.equal(checkoutQuoteError(quote, snapshot.addressId, snapshot.cartRevision, expires - 1), undefined);
  assert.equal(checkoutQuoteError(quote, snapshot.addressId, snapshot.cartRevision, expires), 'QUOTE_EXPIRED');
  assert.equal(checkoutQuoteError(quote, 'other-address', snapshot.cartRevision, expires - 1), 'QUOTE_CHANGED');
  assert.equal(checkoutQuoteError(quote, snapshot.addressId, snapshot.cartRevision + 1, expires - 1), 'QUOTE_CHANGED');
});

test('checkout labels comparisons with different suppliers, prices or delivery days', () => {
  const quote = { supplierId: 'nile', totals: { totalMinor: 152435, shippingMinor: 5000 }, terms: { deliveryDays: 2 } };
  const selected = { items: [{ supplierId: 'nile' }], totalCost: '1524.35', deliveryCost: '50.00', deliveryDays: 2 };
  assert.equal(compareCheckoutQuote(quote, selected), 'checkoutQuoteMatches');
  assert.equal(
    compareCheckoutQuote(quote, { ...selected, items: [{ supplierId: 'delta' }] }),
    'checkoutDifferentSupplier',
  );
  assert.equal(compareCheckoutQuote(quote, { ...selected, deliveryDays: 3 }), 'checkoutQuoteUpdated');
  assert.equal(compareCheckoutQuote(quote, { ...selected, deliveryCost: '49.99' }), 'checkoutQuoteUpdated');
  assert.equal(compareCheckoutQuote(quote, { ...selected, totalCost: '1524.34' }), 'checkoutQuoteUpdated');
});

test('checkout preserves the same confirmation for transport and uncertain response failures', () => {
  for (const status of [undefined, 0, 201, 408, 425, 429, 500, 502, 503])
    assert.equal(orderConfirmationUncertain(status), true);
  for (const status of [400, 401, 404, 409, 422]) assert.equal(orderConfirmationUncertain(status), false);
});
