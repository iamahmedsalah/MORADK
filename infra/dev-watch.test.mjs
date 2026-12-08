import assert from 'node:assert/strict';
import { EventEmitter, on } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';

import { watchDevelopment } from './dev-watch.mjs';

test('development watch serializes saves, ignores generated outputs, and retries after a failed build', async (t) => {
  const workspace = await mkdtemp(join(tmpdir(), 'moradk-dev-watch-'));
  const api = 'apps/api/src/contract.ts';
  const mobile = 'apps/mobile/src/screen.tsx';
  const ranking = 'apps/ranking/ranking.py';
  const pythonDependency = 'apps/ranking/.venv/package.json';
  const openapi = 'packages/contracts/openapi.json';
  const generated = 'packages/api-client/src/generated.ts';
  const save = (path, value) => writeFile(join(workspace, path), value);
  for (const path of [api, mobile, ranking, pythonDependency, openapi, generated, 'infra/placeholder']) {
    await mkdir(join(workspace, dirname(path)), { recursive: true });
    await save(path, 'initial');
  }

  const events = new EventEmitter();
  const tasks = on(events, 'task', { signal: AbortSignal.timeout(12000) });
  const next = async () => (await tasks.next()).value[0];
  const calls = [];
  const initialCheck = Promise.withResolvers();
  const rebuiltCheck = Promise.withResolvers();
  let failNextBuild = false;
  const stop = watchDevelopment(workspace, async (task) => {
    calls.push(task);
    events.emit('task', task);
    if (calls.length === 2) await initialCheck.promise;
    if (calls.length === 5) await rebuiltCheck.promise;
    if (task === 'generate:api' && failNextBuild) {
      failNextBuild = false;
      return false;
    }
    return true;
  });
  t.after(async () => {
    stop();
    initialCheck.resolve();
    rebuiltCheck.resolve();
    await tasks.return();
    await rm(workspace, { recursive: true });
  });

  assert.equal(await next(), 'generate:api');
  assert.equal(await next(), 'check:built');
  await save(openapi, '{}');
  await save(generated, 'export {};');
  await save(pythonDependency, '{}');
  await wait(500);
  initialCheck.resolve();
  await wait(450);
  assert.equal(calls.length, 2);

  failNextBuild = true;
  await save(api, 'invalid contract');
  assert.equal(await next(), 'generate:api');
  await wait(400);
  assert.equal(calls.length, 3);
  await save(api, 'first contract fix');
  await save(api, 'second contract fix');
  assert.equal(await next(), 'generate:api');
  assert.equal(await next(), 'check:built');

  await save(mobile, 'updated screen');
  await wait(400);
  assert.equal(calls.length, 5);
  rebuiltCheck.resolve();
  assert.equal(await next(), 'check:built');
  await save(ranking, 'update Python ranking');
  assert.equal(await next(), 'test:ranking');
  await wait(450);
  assert.deepEqual(calls, [
    'generate:api',
    'check:built',
    'generate:api',
    'generate:api',
    'check:built',
    'check:built',
    'test:ranking',
  ]);
});
