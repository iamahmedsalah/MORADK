import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';

const [origin, option] = process.argv.slice(2);
if (!origin || (option && option !== '--local-swagger')) {
  throw new Error('Usage: node infra/pilot-smoke.mjs <origin> [--local-swagger]');
}

async function read(path, status, headers) {
  const response = await fetch(new URL(path, origin), {
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(response.status, status, path);
  return response;
}

const health = await read('/api/v1/health', 200);
assert.equal((await health.json()).success, true);
const requestId = health.headers.get('X-Request-Id');
assert.match(requestId ?? '', /^[a-f0-9-]{36}$/);

const document = await (await read('/api/v1/openapi.json', 200)).json();
const expected = JSON.parse(await readFile(new URL('../packages/contracts/openapi.json', import.meta.url), 'utf8'));
assert.ok(isDeepStrictEqual(document, expected), 'Served OpenAPI differs from the generated contract for this build');
const operations = Object.values(expected.paths).flatMap((path) => Object.values(path));
await (await read('/api/v1/admin/account-email', 401)).body?.cancel();
await (await read('/api/v1/docs', option === '--local-swagger' ? 200 : 404)).body?.cancel();

for (const path of ['/account-deletion', '/password-recovery']) {
  const page = await (await read(path, 200)).text();
  assert.match(page, /MORADK/);
  assert.match(page, /account-request-title/);
}

const token = process.env.MORADK_SMOKE_ADMIN_TOKEN;
if (token) {
  const mail = await (await read('/api/v1/admin/account-email', 200, { Authorization: `Bearer ${token}` })).json();
  assert.equal(mail.configured, true, 'Account email is unconfigured');
  assert.equal(mail.failed, 0, 'Account email has exhausted deliveries');
}

console.log(`MORADK pilot smoke passed. Verified ${operations.length} OpenAPI operations. Request ID ${requestId}`);
