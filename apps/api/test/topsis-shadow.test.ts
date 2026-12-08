import assert from 'node:assert/strict';
import { test } from 'node:test';

import { TopsisShadow } from '../src/topsis-shadow.js';

const policy = { version: 'fixture-v1', costWeightBps: 2000, deliveryWeightBps: 8000 };
const candidates = [
  { supplierId: 'private-supplier-a', totals: { totalMinor: 100 }, deliveryDays: 4 },
  { supplierId: 'private-supplier-b', totals: { totalMinor: 120 }, deliveryDays: 1 },
];
const algorithmVersion = 'single-supplier-topsis-v1';

void test('TOPSIS shadow sends numbers and reports agreement or failures without exposing input values', async (t) => {
  const log = t.mock.method(console, 'info', (_line: string) => {});
  const fetch = t.mock.method(globalThis, 'fetch');
  const shadow = new TopsisShadow(4101);
  const responses = [
    ['agree', () => Response.json({ algorithmVersion, selectedIndex: 1 })],
    ['differ', () => Response.json({ algorithmVersion, selectedIndex: 0 })],
    ['invalid_response', () => Response.json({ algorithmVersion, selectedIndex: 2 })],
    ['invalid_response', () => Response.json({ algorithmVersion: 'wrong', selectedIndex: 1 })],
    ['invalid_response', () => new Response('invalid JSON')],
    ['unavailable', () => new Response(null, { status: 503 })],
    ['unavailable', () => Promise.reject(new DOMException('private upstream detail', 'TimeoutError'))],
  ] as const;
  for (const [outcome, reply] of responses) {
    fetch.mock.mockImplementationOnce(async () => reply());
    await shadow.compare(candidates, policy, candidates[1].supplierId);
    const { timestamp, ...entry } = JSON.parse(log.mock.calls.at(-1)!.arguments[0]);
    assert.ok(timestamp);
    assert.deepEqual(entry, {
      service: 'api',
      level: 'info',
      message: 'recommendations.topsis_shadow',
      algorithmVersion,
      candidateCount: 2,
      outcome,
    });
  }
  assert.equal(fetch.mock.callCount(), responses.length);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'http://127.0.0.1:4101/v1/topsis');
  assert.equal(options?.redirect, 'error');
  assert.ok(options?.signal);
  assert.ok(typeof options.body === 'string');
  assert.deepEqual(JSON.parse(options.body), {
    criteriaVersion: 'single-supplier-cost-delivery-v1',
    costWeightBps: 2000,
    deliveryWeightBps: 8000,
    candidates: [
      { totalMinor: 100, deliveryDays: 4 },
      { totalMinor: 120, deliveryDays: 1 },
    ],
  });
});

void test('TOPSIS shadow bounds provider work and skips ineligible comparisons', async (t) => {
  const log = t.mock.method(console, 'info', (_line: string) => {});
  let release!: () => void;
  const completion = new Promise<void>((resolve) => {
    release = resolve;
  });
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    await completion;
    return Response.json({ algorithmVersion, selectedIndex: 0 });
  });
  const shadow = new TopsisShadow(4101);
  const compare = () => shadow.compare(candidates, policy, candidates[0].supplierId);
  await shadow.compare(candidates.slice(0, 1), policy, candidates[0].supplierId);
  await shadow.compare(
    Array.from({ length: 101 }, () => candidates[0]),
    policy,
    candidates[0].supplierId,
  );
  const pending = Array.from({ length: 4 }, compare);
  await compare();
  assert.equal(fetch.mock.callCount(), 4);
  assert.deepEqual(
    log.mock.calls.map(({ arguments: [line] }) => JSON.parse(line).outcome),
    ['candidate_limit', 'busy'],
  );
  release();
  await Promise.all(pending);
  await compare();
  assert.equal(fetch.mock.callCount(), 5);
});
