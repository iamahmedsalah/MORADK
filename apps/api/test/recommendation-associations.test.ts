import assert from 'node:assert/strict';
import { test } from 'node:test';

import { evaluateAssociations } from '../src/recommendation-associations.js';

void test('association evaluation waits for diverse baskets and fits rules using the training partition only', () => {
  assert.equal(evaluateAssociations([]).ready, false);
  const train = Array.from({ length: 100 }, (_, index) => ({
    period: 'train' as const,
    buyer: `train-buyer-${index % 20}`,
    products: index % 2 ? ['a', 'b'] : ['c', 'd'],
  }));
  const testBaskets = Array.from({ length: 30 }, (_, index) => ({
    period: 'test' as const,
    buyer: `test-buyer-${index % 5}`,
    products: ['a', 'test-only'],
  }));
  const result = evaluateAssociations([...train, ...testBaskets]);
  assert.equal(result.ready, true);
  if (!result.ready) return;
  assert.equal(result.anchors, 60);
  assert.equal(result.covered, 30);
  assert.equal(result.associationHits, 0);
  assert.equal(result.popularityHits, 30);
});
