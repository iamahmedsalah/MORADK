import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

import { runPilotLoad } from './pilot-load.mjs';

async function listen(t, handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  return `http://127.0.0.1:${server.address().port}`;
}

const requestId = '37165a7b-5b44-4b16-985f-48e7a934b491';

test('pilot load limits concurrent GETs and only sends the buyer token to catalog reads', async (t) => {
  const calls = [];
  let active = 0;
  let peak = 0;
  const origin = await listen(t, async (request, response) => {
    calls.push([request.method, request.url, request.headers.authorization]);
    active++;
    peak = Math.max(peak, active);
    await delay(35);
    active--;
    const body = {
      '/api/v1/health': { success: true },
      '/api/v1/auth/capabilities': { googleSignIn: false, googleRegistration: false, emailRegistration: false },
      '/api/v1/catalog/search?limit=10': { items: [] },
    }[request.url];
    response.writeHead(200, { 'Content-Type': 'application/json', 'X-Request-Id': requestId });
    response.end(JSON.stringify(body));
  });
  const buyerToken = 'fixture-buyer-token';
  const report = await runPilotLoad(origin, { requests: 5, concurrency: 2, buyerToken });
  assert.equal(peak, 2);
  assert.equal(calls.length, 15);
  for (const [method, path, authorization] of calls) {
    assert.equal(method, 'GET');
    assert.equal(authorization, path.startsWith('/api/v1/catalog/') ? `Bearer ${buyerToken}` : undefined);
  }
  assert.ok(!JSON.stringify(report).includes(buyerToken));
  for (const operation of report.operations) {
    assert.equal(operation.successful, 5);
    assert.deepEqual(operation.failures, {});
    assert.ok(operation.p95Ms >= operation.p50Ms);
  }
});

test('pilot load classifies invalid replies and reports redirects without following them', async (t) => {
  const origin = await listen(t, (request, response) => {
    if (request.url === '/api/v1/health') return response.writeHead(302, { Location: '/redirect' }).end();
    assert.equal(request.url, '/api/v1/auth/capabilities');
    return response.writeHead(200, { 'X-Request-Id': requestId }).end('{"unexpected":true}');
  });
  const report = await runPilotLoad(origin, { requests: 1, concurrency: 1 });
  assert.deepEqual(
    report.operations.map((operation) => operation.failures),
    [{ http_302: 1 }, { invalid_response: 1 }],
  );
  assert.ok(report.operations.every((operation) => operation.p95Ms === null));
  await assert.rejects(runPilotLoad('http://staging.example.test'), /HTTPS origin/);
  await assert.rejects(runPilotLoad(origin, { requests: 201 }), /requests per operation/);
});
