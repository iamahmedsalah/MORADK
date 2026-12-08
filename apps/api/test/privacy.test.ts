import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';

import { auditDetails } from '../src/audit-details.js';

void test('audit projects permitted fields and removes extra nested values', () => {
  assert.deepEqual(
    auditDetails('offer.updated', {
      available: true,
      minimumPacks: 1,
      incrementPacks: 1,
      supplierSku: 'private-code',
      tiers: [{ fromPacks: 1, unitPriceMinor: 1000, authorization: 'private-token' }],
    }),
    { available: true, minimumPacks: 1, incrementPacks: 1, tiers: [{ fromPacks: 1, unitPriceMinor: 1000 }] },
  );
  assert.deepEqual(auditDetails('order.cancelled', { reason: 'separately recorded' }), {});
});

void test('database commands and broken service configuration never print raw connection details', () => {
  const value = 'moradk-runtime-private-test';
  const scenarios = [
    { entry: 'main', args: [], database: value, event: 'config.invalid' },
    { entry: 'worker-main', args: [], database: value, event: 'config.invalid' },
    {
      entry: 'manage',
      args: ['migrate'],
      database: `postgresql://fixture:${value}@127.0.0.1:1/local`,
      event: 'database.operation_failed',
    },
  ];
  for (const { entry, args, database, event } of scenarios) {
    const script = join(__dirname, '../src', entry + '.js');
    const result = spawnSync(process.execPath, [script, ...args], {
      env: { ...process.env, APP_ENV: 'local', DATABASE_URL: database },
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    const lines = (result.stdout + result.stderr).trim().split(/\r?\n/);
    assert.ok(
      lines.every((line) => !line.includes(value)),
      'Private connection details appeared in logs',
    );
    assert.ok(lines.some((line) => JSON.parse(line).message === event));
  }
});
