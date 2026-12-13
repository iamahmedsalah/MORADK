import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';

const [origin, ...options] = process.argv.slice(2);
if (!origin || options.some((option) => !['--local-swagger', '--api-only'].includes(option))) {
  throw new Error('Usage: node infra/pilot-smoke.mjs <origin> [--local-swagger] [--api-only]');
}

async function read(path, status, { headers, method = 'GET' } = {}) {
  const response = await fetch(new URL(path, origin), {
    method,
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

const protectedOperations = [
  ['/api/v1/admin/account-email', 'GET'],
  ['/api/v1/catalog/search', 'GET'],
  ['/api/v1/catalog/search/suggestions', 'GET'],
  ['/api/v1/catalog/recommendations', 'GET'],
  ['/api/v1/catalog/voice-transcription', 'GET'],
  ['/api/v1/catalog/voice-transcription?provider=deepgram', 'POST'],
  ['/api/v1/catalog/voice-transcription?provider=groq', 'POST'],
  ['/api/v1/catalog/voice-search', 'POST'],
  ['/api/v1/recommendations/strategies', 'POST'],
];
for (const [path, method] of protectedOperations) {
  const result = await read(path, 401, { method });
  assert.equal((await result.json()).code, 'AUTH_REQUIRED', `${method} ${path}`);
}
await (await read('/api/v1/docs', options.includes('--local-swagger') ? 200 : 404)).body?.cancel();

if (!options.includes('--api-only')) {
  for (const path of ['/account-deletion', '/password-recovery']) {
    const page = await (await read(path, 200)).text();
    assert.match(page, /MORADK/);
    assert.match(page, /account-request-title/);
  }
}

const token = process.env.MORADK_SMOKE_ADMIN_TOKEN;
if (token) {
  const mail = await (
    await read('/api/v1/admin/account-email', 200, { headers: { Authorization: `Bearer ${token}` } })
  ).json();
  assert.equal(mail.configured, true, 'Account email is unconfigured');
  assert.equal(mail.failed, 0, 'Account email has exhausted deliveries');
}

console.log(
  `MORADK pilot smoke passed. Matched ${operations.length} OpenAPI operations and checked ${protectedOperations.length} anonymous requests. Request ID ${requestId}`,
);
