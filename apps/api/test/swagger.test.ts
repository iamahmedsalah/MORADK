import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';

import { createApp } from '../src/app.js';
import { routes, type Route } from '../src/contract.js';
import { apiPrefix } from '../src/openapi.js';

async function withApi(environment: string | undefined, exercise: (base: string) => Promise<void>) {
  const previous = process.env.APP_ENV;
  if (environment === undefined) delete process.env.APP_ENV;
  else process.env.APP_ENV = environment;
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  try {
    app = await createApp();
    await app.listen(0, '127.0.0.1');
    await exercise((await app.getUrl()) + apiPrefix);
  } finally {
    if (previous === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = previous;
    await app?.close();
  }
}

void test('local Swagger UI ships its assets and uses the shared OpenAPI document', async () => {
  await withApi('local', async (base) => {
    const [page, css, bundle, init, contract, me] = await Promise.all([
      fetch(base + '/docs'),
      fetch(base + '/docs/swagger-ui.css'),
      fetch(base + '/docs/swagger-ui-bundle.js'),
      fetch(base + '/docs/swagger-ui-init.js'),
      fetch(base + '/openapi.json'),
      fetch(base + '/me'),
    ]);
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type') ?? '', /^text\/html/);
    assert.match(await page.text(), /MORADK API/);
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type') ?? '', /^text\/css/);
    await css.arrayBuffer();
    assert.equal(bundle.status, 200);
    assert.match(bundle.headers.get('content-type') ?? '', /javascript/);
    await bundle.arrayBuffer();
    assert.equal(init.status, 200);
    const script = await init.text();
    assert.match(script, /"swaggerUrl": "\/api\/v1\/openapi\.json"/);
    assert.match(script, /"persistAuthorization": false/);
    assert.match(script, /"validatorUrl": null/);
    assert.equal(contract.status, 200);
    const generated = await readFile(join(__dirname, '../../../../packages/contracts/openapi.json'), 'utf8');
    assert.deepEqual(await contract.json(), JSON.parse(generated));
    assert.equal(me.status, 401);
    assert.deepEqual(await me.json(), { code: 'AUTH_REQUIRED' });
  });
});

void test('Swagger UI and its assets are unavailable outside local mode', async () => {
  for (const environment of [undefined, 'preview', 'staging', 'production']) {
    await withApi(environment, async (base) => {
      for (const path of ['/docs', '/docs/swagger-ui-bundle.js', '/docs-json']) {
        const response = await fetch(base + path);
        assert.equal(response.status, 404);
        await response.text();
      }
      const contract = await fetch(base + '/openapi.json');
      assert.equal(contract.status, 200);
      assert.equal((await contract.json()).openapi, '3.1.0');
    });
  }
});

void test('every protected OpenAPI operation rejects anonymous calls without a database fixture', async () => {
  await withApi(undefined, async (base) => {
    for (const [name, route] of Object.entries<Route>(routes)) {
      if (!route.access) continue;
      const path = route.path.replace(/\{\w+\}/g, '00000000-0000-4000-8000-000000000001');
      const response = await fetch(base + path, { method: route.method.toUpperCase() });
      assert.equal(response.status, 401, name);
      assert.deepEqual(await response.json(), { code: 'AUTH_REQUIRED' }, name);
    }
  });
});
