import assert from 'node:assert/strict';
import { randomUUID, scryptSync } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test, type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

import { LoginTicket, OAuth2Client } from 'google-auth-library';

import { AccountActions } from '../src/account-actions.js';
import { AccountMail } from '../src/account-mail.js';
import { evaluateAllocation } from '../src/allocation.js';
import { createApp } from '../src/app.js';
import { BuyerRegistration } from '../src/buyer-registration.js';
import { Catalog } from '../src/catalog.js';
import { errorSchema, routes, type Route } from '../src/contract.js';
import { Db, migrate, sha256 } from '../src/db.js';
import { apiPrefix } from '../src/openapi.js';
import { Outbox } from '../src/outbox.js';
import { recommendationReadiness } from '../src/recommendation-readiness.js';
import { pruneRecommendationSnapshots } from '../src/recommendations.js';
import { localPassword, seed, seedIds as ids } from '../src/seed.js';
import { releaseExpiredStock, confirmGroup, holdStock, commitStock, restoreStock } from '../src/stock.js';

const config = process.env.TEST_DATABASE_URL;
if (!config || !/^\/moradk_test(?:_\w+)?$/.test(new URL(config).pathname)) {
  throw new Error('Set TEST_DATABASE_URL to a disposable moradk_test database');
}
if (config === process.env.DATABASE_URL) throw new Error('TEST_DATABASE_URL must differ from DATABASE_URL');
process.env.DATABASE_URL = config;
process.env.ARGON2ID_PASSWORD_WRITES = 'true';
process.env.ACCOUNT_ACTION_SECRET = '57'.repeat(32);
process.env.ACCOUNT_EMAIL_FROM = 'MORADK <sender@example.test>';
process.env.RESEND_API_KEY = 'fixture-no-email-delivery';
delete process.env.RECOMMENDATION_RANKING_POLICY;
delete process.env.RECOMMENDATION_TOPSIS_PORT;
let app: Awaited<ReturnType<typeof createApp>>;
let db: Db;
let base: string;
type Tokens = { accessToken: string; refreshToken: string };
type Json = Record<string, any>;
const headers = (tokens?: Tokens): Record<string, string> =>
  tokens ? { Authorization: 'Bearer ' + tokens.accessToken } : {};
const operations = Object.entries<Route>(routes).map(([name, route]) => ({
  name,
  route,
  method: route.method.toUpperCase(),
  pattern: new RegExp(`^${route.path.replace(/\{\w+\}/g, '[^/]+')}$`),
}));
const verifiedSuccesses = new Set<string>();
const expectedMigrations = [
  '001_identity_catalog.sql',
  '002_commerce_outbox.sql',
  '003_google_identity.sql',
  '004_business_setup.sql',
  '005_catalog_moderation.sql',
  '006_account_actions.sql',
  '007_buyer_registration.sql',
  '008_recommendation_snapshots.sql',
  '009_catalog_discovery.sql',
  '010_operations_diagnostics.sql',
  '011_stock_holds.sql',
];

before(async () => {
  app = await createApp();
  db = app.get(Db);
  const existing = await db.query("SELECT to_regclass('public.schema_migrations') AS applied");
  assert.equal(existing.rows[0].applied, null, 'A fresh integration database is required');
  await migrate(db);
  await migrate(db);
  const applied = await db.query<{ name: string }>('SELECT name FROM schema_migrations ORDER BY name');
  assert.deepEqual(
    applied.rows.map((migration) => migration.name),
    expectedMigrations,
  );
  await seed(db);
  await seed(db);
  await app.listen(0, '127.0.0.1');
  base = (await app.getUrl()) + apiPrefix;
});
after(async () => {
  await app?.close();
});

function verifySuccess(path: string, method: string, status: number, data: unknown) {
  if (status < 200 || status >= 300) return;
  const operation = operations.find((entry) => entry.method === method && entry.pattern.test(path.split('?')[0]));
  assert.ok(operation, `Undocumented successful API operation: ${method} ${path.split('?')[0]}`);
  assert.equal(status, operation.route.status ?? 200, operation.name);
  const result = operation.route.response.safeParse(data);
  assert.ok(
    result.success,
    `${operation.name} response differs from the contract: ${result.error?.issues
      .map(({ path, code }) => `${path.join('.') || '(root)'} ${code}`)
      .join(', ')}`,
  );
  verifiedSuccesses.add(operation.name);
}

async function request(path: string, options: { method?: string; tokens?: Tokens; body?: object; key?: string } = {}) {
  const method = options.method ?? 'GET';
  const response = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers(options.tokens),
      ...(options.key && { 'Idempotency-Key': options.key }),
    },
    ...(options.body && { body: JSON.stringify(options.body) }),
  });
  const data = (await response.json()) as Json;
  verifySuccess(path, method, response.status, data);
  return { status: response.status, data };
}

void test('every role-scoped route rejects disallowed roles and enforces buyer approval', async () => {
  const actors = {
    buyer_staff: await login('buyer2', 'giza-market'),
    supplier_staff: await login('supplier2', 'delta-wholesale'),
    platform_admin: await login('admin', 'moradk-admin'),
  };
  const pending = await login('pending', 'pending-market');
  for (const { route, method, name } of operations) {
    if (!route.access || route.access === 'authenticated') continue;
    const path = route.path.replace(/\{\w+\}/g, ids.address);
    const expectDenied = async (code: string, tokens: Tokens) => {
      const response = await request(path, { method, tokens });
      assert.equal(response.status, 403, name);
      assert.deepEqual(errorSchema.parse(response.data), { code }, name);
    };
    const roles = typeof route.access === 'string' ? [route.access] : route.access;
    await Promise.all(
      Object.entries(actors)
        .filter(([role]) => !roles.some((allowed) => allowed === role))
        .map(([, tokens]) => expectDenied('FORBIDDEN', tokens)),
    );
    if (roles.includes('buyer_staff')) {
      await expectDenied('BUSINESS_APPROVAL_REQUIRED', pending);
    }
  }
});

void test('public operations with structured input reject missing fields', async () => {
  for (const { route, method, name } of operations) {
    if (route.access || !route.body) continue;
    const response = await request(route.path, { method, body: {} });
    assert.equal(response.status, 400, name);
    assert.equal(errorSchema.parse(response.data).code, 'VALIDATION_FAILED', name);
  }
});

void test('legacy scrypt credentials upgrade once while simultaneous sign-ins remain valid', async () => {
  const email = 'legacy-buyer@moradk.test';
  const salt = '7f'.repeat(16);
  const legacy = `${salt}:${scryptSync(localPassword, salt, 64).toString('hex')}`;
  const result = await db.query<{ id: string }>(
    'INSERT INTO users (email, name, password_hash) VALUES ($1, $1, $2) RETURNING id',
    [email, legacy],
  );
  await db.query("INSERT INTO memberships VALUES ($1, $2, 'buyer_staff')", [result.rows[0].id, ids.buyer]);

  const signIn = (password: string) =>
    request('/auth/login', { method: 'POST', body: { email, password, organization: 'dokki-market' } });
  const stored = async () =>
    (await db.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE email = $1', [email])).rows[0]
      .password_hash;

  assert.equal((await signIn('wrong password')).status, 401);
  assert.equal(await stored(), legacy);
  const firstLogins = await Promise.all([signIn(localPassword), signIn(localPassword)]);
  assert.deepEqual(
    firstLogins.map(({ status }) => status),
    [200, 200],
  );
  const upgraded = await stored();
  assert.match(upgraded, /^\$argon2id\$v=19\$/);
  assert.equal((await signIn(localPassword)).status, 200);
  assert.equal(await stored(), upgraded);
});

void test('Google is disabled without configuration and enforces single-use proofs and buyer approval', async (t) => {
  const original = { audience: process.env.GOOGLE_CLIENT_ID, registration: process.env.GOOGLE_REGISTRATION_ENABLED };
  t.after(() => {
    if (original.audience === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = original.audience;
    if (original.registration === undefined) delete process.env.GOOGLE_REGISTRATION_ENABLED;
    else process.env.GOOGLE_REGISTRATION_ENABLED = original.registration;
  });
  const send = (path: string, body?: object, tokens?: Tokens) => request(path, { method: 'POST', body, tokens });
  delete process.env.GOOGLE_CLIENT_ID;
  assert.equal((await send('/auth/google/challenge')).status, 404);
  process.env.GOOGLE_CLIENT_ID = 'moradk-integration.apps.googleusercontent.com';
  process.env.GOOGLE_REGISTRATION_ENABLED = 'true';
  let verifiedNonce = '';
  let verifiedEmail = 'new-buyer@gmail.com';
  let googleSubject = 'integration-google-new';
  let claimsOverride: Record<string, unknown> = {};
  const now = Math.floor(Date.now() / 1000);
  t.mock.method(
    OAuth2Client.prototype,
    'verifyIdToken',
    async () =>
      new LoginTicket(undefined, {
        iss: 'https://accounts.google.com',
        sub: googleSubject,
        aud: process.env.GOOGLE_CLIENT_ID ?? '',
        iat: now,
        exp: now + 300,
        email: verifiedEmail,
        email_verified: true,
        name: 'Google Fixture',
        ...{ nonce: verifiedNonce, ...claimsOverride },
      }),
  );
  const challenge = await send('/auth/google/challenge');
  assert.equal(challenge.status, 200);
  verifiedNonce = challenge.data.nonce;
  const exchangeBody = { idToken: 'test-provider-token', nonce: verifiedNonce };
  for (const [claim, value] of [
    ['iss', 'https://example.invalid'],
    ['sub', ''],
    ['aud', 'another-client.apps.googleusercontent.com'],
    ['nonce', 'b'.repeat(64)],
    ['iat', now + 120],
    ['exp', now - 1],
    ['email', 'invalid-address'],
    ['email_verified', false],
    ['hd', 'invalid domain'],
  ] as const) {
    claimsOverride = { [claim]: value };
    const rejected = await send('/auth/google/exchange', exchangeBody);
    assert.equal(rejected.status, 401, claim);
    assert.equal(rejected.data.code, 'GOOGLE_CREDENTIAL_INVALID', claim);
  }
  claimsOverride = {};
  const concurrent = await Promise.all([
    send('/auth/google/exchange', exchangeBody),
    send('/auth/google/exchange', exchangeBody),
  ]);
  assert.deepEqual(
    concurrent.map(({ status }) => status).sort((first, second) => first - second),
    [200, 401],
  );
  assert.equal(concurrent.find(({ status }) => status === 401)?.data.code, 'GOOGLE_FLOW_EXPIRED');
  const ticket = routes.googleExchange.response.parse(concurrent.find(({ status }) => status === 200)?.data);
  const newFlow = async () => {
    const challenge = await send('/auth/google/challenge');
    assert.equal(challenge.status, 200);
    verifiedNonce = challenge.data.nonce;
    const exchange = await send('/auth/google/exchange', { idToken: 'test-provider-token', nonce: verifiedNonce });
    assert.equal(exchange.status, 200);
    return exchange.data;
  };
  assert.equal(ticket.canRegister, true);
  assert.equal(
    (await send('/auth/google/exchange', { idToken: 'test-provider-token', nonce: verifiedNonce })).status,
    401,
  );
  const registration = await send('/auth/google/register', {
    proof: ticket.proof,
    slug: 'google-fixture',
    business: 'Google Fixture',
  });
  assert.equal(registration.status, 201);
  const registered = routes.googleRegister.response.parse(registration.data);
  const me = await request('/me', { tokens: registered });
  assert.equal(me.data.approval, 'pending');
  assert.equal((await request('/organizations/current/addresses', { tokens: registered })).status, 403);
  assert.equal(
    (await send('/auth/google/register', { proof: ticket.proof, slug: 'google-fixture-2', business: 'Replay' })).status,
    401,
  );
  const returning = await newFlow();
  assert.equal(returning.canRegister, false);
  assert.equal(returning.organizations[0].slug, 'google-fixture');
  assert.equal(
    (await send('/auth/google/login', { proof: returning.proof, organization: 'dokki-market' })).status,
    403,
  );
  assert.equal(
    (await send('/auth/google/login', { proof: returning.proof, organization: 'google-fixture' })).status,
    200,
  );
  assert.equal((await send('/auth/google/unlink', { password: localPassword }, registered)).status, 403);

  googleSubject = 'integration-google-existing';
  verifiedEmail = 'buyer@moradk.test';
  const collision = await newFlow();
  assert.equal(
    (await send('/auth/google/register', { proof: collision.proof, slug: 'collision', business: 'Collision' })).status,
    409,
  );
  const buyer = await login('buyer', 'dokki-market');
  const status = () => request('/auth/google/link', { tokens: buyer });
  assert.deepEqual((await status()).data, { linked: false, maskedEmail: null, canUnlink: false });
  assert.equal((await send('/auth/google/link', { proof: collision.proof, password: 'wrong' }, buyer)).status, 403);
  assert.equal(
    (await send('/auth/google/link', { proof: collision.proof, password: localPassword }, buyer)).status,
    200,
  );
  const linked = await newFlow();
  assert.deepEqual((await status()).data, { linked: true, maskedEmail: 'b•••@moradk.test', canUnlink: true });
  const googleLogin = await send('/auth/google/login', { proof: linked.proof, organization: 'dokki-market' });
  assert.equal(googleLogin.status, 200);
  assert.equal((await send('/auth/google/unlink', { password: localPassword }, buyer)).status, 200);
  assert.deepEqual((await status()).data, { linked: false, maskedEmail: null, canUnlink: false });
  assert.equal((await request('/me', { tokens: routes.googleLogin.response.parse(googleLogin.data) })).status, 401);
  assert.equal((await request('/me', { tokens: buyer })).status, 200);
});

async function login(email: string, organization: string) {
  const response = await request('/auth/login', {
    method: 'POST',
    body: { email: email + '@moradk.test', password: localPassword, organization },
  });
  assert.equal(response.status, 200, JSON.stringify(response));
  return routes.login.response.parse(response.data);
}

function line(tokens: Tokens, offer: string, packs: number, replaceSupplier = false) {
  return request('/cart/lines/' + offer, { method: 'PUT', tokens, body: { packs, replaceSupplier } });
}

function quote(tokens: Tokens, addressId: string = ids.address) {
  return request('/checkout/quotes', { method: 'POST', tokens, body: { addressId } });
}

function place(tokens: Tokens, quoteId: string, key: string) {
  return request('/orders', { method: 'POST', tokens, key, body: { quoteId } });
}

const oilVariant = '60000000-0000-4000-8000-000000000001';
async function verifyCatalogDiscovery(buyer: Tokens) {
  const cart = await request('/cart', { tokens: buyer });
  const search = (query: Record<string, string>) =>
    request(`/catalog/search?${new URLSearchParams(query)}`, { tokens: buyer });
  const oil = await search({ search: 'زَيْت عباد السمس', addressId: ids.address, availableOnly: 'true' });
  assert.equal(oil.status, 200);
  assert.equal(oil.data.items[0]?.id, ids.oil);
  assert.equal(oil.data.items[0].offer.minimumPacks, 2);
  const oilCategory = oil.data.items[0].categoryId;
  const english = await search({ search: 'sunflower oil', categoryId: oilCategory });
  assert.deepEqual(
    english.data.items.map(({ id }: { id: string }) => id),
    [ids.oil],
  );
  const suggestions = await request('/catalog/search/suggestions?search=sunflower', { tokens: buyer });
  assert.equal(suggestions.data.suggestions[0]?.id, ids.oil);
  assert.ok(suggestions.data.categories.some(({ id }: { id: string }) => id === oilCategory));
  assert.equal((await search({ addressId: ids.otherAddress })).data.code, 'ADDRESS_NOT_FOUND');
  const home = await request(`/catalog/recommendations?addressId=${ids.address}`, { tokens: buyer });
  assert.ok(home.data.items.some(({ id }: { id: string }) => id === ids.oil));
  const related = await request(`/catalog/recommendations?addressId=${ids.address}&productId=${ids.oil}`, {
    tokens: buyer,
  });
  assert.ok(
    related.data.items.some(
      ({ id, reason }: { id: string; reason: string }) => id === ids.rice && reason === 'complementary',
    ),
  );
  assert.ok(related.data.items.every(({ id, offer }: { id: string; offer: unknown }) => id !== ids.oil && !!offer));
  assert.equal(
    (await request(`/catalog/recommendations?addressId=${ids.otherAddress}`, { tokens: buyer })).status,
    404,
  );
  assert.deepEqual(await request('/cart', { tokens: buyer }), cart);
}

void test('catalog import preview reports collisions and rolls back products and audit events', async () => {
  const admin = await login('admin', 'moradk-admin');
  const item = {
    name: 'معاينة اختبار',
    brand: 'روابي',
    category: 'زيوت',
    aliases: [],
    variants: [{ name: 'زجاجة', baseSize: '1', baseUnit: 'L' }],
  };
  const before = await db.query('SELECT count(*) FROM audit_events');
  const preview = await request('/admin/catalog/products/import/preview', {
    method: 'POST',
    tokens: admin,
    body: {
      rows: [
        item,
        item,
        { ...item, name: 'صنف بعبوة غير صالحة', variants: [{ ...item.variants[0], baseUnit: 'unknown' }] },
      ],
    },
  });
  assert.deepEqual(preview.data.results, [
    { row: 1, status: 'ready' },
    { row: 2, status: 'rejected', code: 'PRODUCT_ALREADY_EXISTS' },
    { row: 3, status: 'rejected', code: 'CATALOG_UNIT_UNKNOWN' },
  ]);
  assert.deepEqual((await db.query('SELECT count(*) FROM audit_events')).rows, before.rows);
  assert.equal((await db.query('SELECT 1 FROM canonical_products WHERE name = $1', [item.name])).rowCount, 0);
});

function compare(tokens: Tokens | undefined, baseUnits = 24, addressId: string = ids.address) {
  return request('/recommendations/compare', {
    method: 'POST',
    tokens,
    body: { addressId, variantId: oilVariant, baseUnits },
  });
}

void test('voice search resolves Arabic and English catalog names for buyer review without writes', async (t) => {
  const [buyer, pending, supplier] = await Promise.all([
    login('buyer', 'dokki-market'),
    login('pending', 'pending-market'),
    login('supplier', 'nile-wholesale'),
  ]);
  await t.test('catalog discovery ranks Arabic and English matches and scopes offers to owned addresses', () =>
    verifyCatalogDiscovery(buyer),
  );
  const transcript = 'عايز ٢ كرتونة زيت عبّاد الشمس و۳ أكياس ارز مصري\nBLACK TEA\nمنتج غير معروف';
  const search = (body: object, tokens?: Tokens) => request('/catalog/voice-search', { method: 'POST', body, tokens });
  const cartBefore = await request('/cart', { tokens: buyer });
  const ordersBefore = await request('/orders', { tokens: buyer });
  assert.equal((await search({ transcript })).status, 401);
  assert.equal((await search({ transcript }, pending)).data.code, 'BUSINESS_APPROVAL_REQUIRED');
  assert.equal((await search({ transcript }, supplier)).status, 403);
  for (const body of [
    { transcript: ' ' },
    { transcript: 'x'.repeat(401) },
    { transcript: '،؛' },
    { transcript: Array(11).fill('tea').join('\n') },
    { transcript, addressId: ids.address },
  ]) {
    assert.equal((await search(body, buyer)).status, 400);
  }

  const first = await search({ transcript }, buyer);
  assert.equal(first.status, 200);
  const summary = (data: unknown) =>
    routes.voiceSearch.response.parse(data).lines.map(({ quantity, unit, status, candidates }) => ({
      quantity,
      unit,
      status,
      ids: candidates.map(({ id }) => id),
    }));
  assert.deepEqual(summary(first.data), [
    { quantity: 2, unit: 'carton', status: 'matched', ids: [ids.oil] },
    { quantity: 3, unit: 'bag', status: 'matched', ids: [ids.rice] },
    { quantity: null, unit: null, status: 'matched', ids: [ids.tea] },
    { quantity: null, unit: null, status: 'not_found', ids: [] },
  ]);
  const spoken = await search({ transcript: 'عايز إتنين كرتونة زيت عباد الشمس.\nتلات أكياس أرز مصري!' }, buyer);
  assert.equal(spoken.status, 200);
  assert.deepEqual(summary(spoken.data), [
    { quantity: 2, unit: 'carton', status: 'matched', ids: [ids.oil] },
    { quantity: 3, unit: 'bag', status: 'matched', ids: [ids.rice] },
  ]);
  const joined = await search({ transcript: 'عايز إتْنين كرتونة زيت عباد الشمس وتلات أكياس أرز مصري' }, buyer);
  assert.equal(joined.status, 200);
  assert.deepEqual(summary(joined.data), summary(spoken.data));
  for (const phrase of ['كارتونة', 'كرتونتين', 'كرتونيتن', '٢ كارتونة', 'اتنين كارتونة']) {
    const input = phrase + ' زيت عباد الشمس';
    const typed = await request('/catalog/search?search=' + encodeURIComponent(input), { tokens: buyer });
    assert.equal(typed.data.items[0]?.id, ids.oil);
    assert.equal(typed.data.items[0]?.offer?.saleUnit, 'carton');
    const voice = await search({ transcript: 'عايز ' + input }, buyer);
    assert.deepEqual(summary(voice.data), [
      { quantity: phrase === 'كارتونة' ? 1 : 2, unit: 'carton', status: 'matched', ids: [ids.oil] },
    ]);
  }
  const dual = await search({ transcript: 'كرتونتين زيت عباد الشمس وتلات شكاير أرز مصري' }, buyer);
  assert.deepEqual(summary(dual.data), summary(spoken.data));
  const packsOnly = await search({ transcript: 'كرتونة كرتونيتن' }, buyer);
  assert.equal(packsOnly.data.lines[0].status, 'not_found');
  const approximate = await search({ transcript: '٣ كرتونة زيت عباد السمس' }, buyer);
  assert.equal(approximate.data.lines[0].matchType, 'approximate');
  assert.equal(approximate.data.lines[0].quantity, 3);
  assert.equal(approximate.data.lines[0].candidates[0].id, ids.oil);
  const branded = await search({ transcript: 'اتناشر كرتونة زيت عباد الشمس روابي' }, buyer);
  assert.deepEqual(summary(branded.data), [{ quantity: 12, unit: 'carton', status: 'matched', ids: [ids.oil] }]);
  const uncertain = await search({ transcript: '٠ كرتونة زيت عباد الشمس؛ ٢٫٥ أرز مصري؛ 10001 black tea' }, buyer);
  assert.equal(uncertain.status, 200);
  assert.deepEqual(summary(uncertain.data), [
    { quantity: null, unit: 'carton', status: 'matched', ids: [ids.oil] },
    { quantity: null, unit: null, status: 'not_found', ids: [] },
    { quantity: null, unit: null, status: 'matched', ids: [ids.tea] },
  ]);

  await db.query('INSERT INTO product_aliases VALUES ($1, $3), ($2, $3), ($1, $4), ($1, $5)', [
    ids.oil,
    ids.rice,
    'اختبار المطابقة',
    'إختبار المطابقة',
    'اسم وواحد مميز جديد',
  ]);
  try {
    const conjunctionInName = await search({ transcript: 'إتنين كرتونة اسم وواحد مميز جديد' }, buyer);
    assert.equal(conjunctionInName.status, 200);
    assert.deepEqual(summary(conjunctionInName.data), [
      { quantity: 2, unit: 'carton', status: 'matched', ids: [ids.oil] },
    ]);
    const ambiguous = await search({ transcript: 'اختبار المطابقة' }, buyer);
    assert.equal(ambiguous.status, 200);
    const [result] = summary(ambiguous.data);
    assert.equal(result.status, 'ambiguous');
    assert.deepEqual(new Set(result.ids), new Set([ids.oil, ids.rice]));

    await db.query('UPDATE canonical_products SET active = false WHERE id = $1', [ids.rice]);
    const archived = await search({ transcript: 'اختبار المطابقة' }, buyer);
    assert.deepEqual(summary(archived.data), [{ quantity: null, unit: null, status: 'matched', ids: [ids.oil] }]);
  } finally {
    await db.query('UPDATE canonical_products SET active = true WHERE id = $1', [ids.rice]);
    await db.query('DELETE FROM product_aliases WHERE alias IN ($1, $2, $3)', [
      'اختبار المطابقة',
      'إختبار المطابقة',
      'اسم وواحد مميز جديد',
    ]);
  }
  assert.deepEqual(await request('/cart', { tokens: buyer }), cartBefore);
  assert.deepEqual(await request('/orders', { tokens: buyer }), ordersBefore);
  await t.test('cloud transcription checks access, WAV, and both provider contracts', (context) =>
    verifyVoiceTranscription(context, buyer, pending, supplier),
  );
});

async function verifyVoiceTranscription(t: TestContext, buyer: Tokens, pending: Tokens, supplier: Tokens) {
  const keys = ['DEEPGRAM_API_KEY', 'GROQ_API_KEY', 'GROQ_STT_USD_PER_HOUR'];
  const previous = keys.map((key) => [key, process.env[key]] as const);
  for (const key of keys) delete process.env[key];
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const wav = Buffer.alloc(44 + 32000);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(16000, 24);
  wav.writeUInt32LE(32000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(wav.length - 44, 40);
  const upload = (tokens?: Tokens, file = wav, type = 'audio/wav', query = '?provider=deepgram') =>
    fetch(base + '/catalog/voice-transcription' + query, {
      method: 'POST',
      headers: { 'Content-Type': type, ...headers(tokens) },
      body: new Uint8Array(file),
    });
  const expectCode = async (response: Response, status: number, code: string) => {
    assert.equal(response.status, status);
    assert.equal((await response.json()).code, code);
  };
  const capability = () => request('/catalog/voice-transcription', { tokens: buyer });
  assert.deepEqual((await capability()).data, { deepgramEnabled: false, groqEnabled: false });
  await expectCode(await upload(), 401, 'AUTH_REQUIRED');
  await expectCode(await upload(pending), 403, 'BUSINESS_APPROVAL_REQUIRED');
  await expectCode(await upload(supplier), 403, 'FORBIDDEN');
  await expectCode(await upload(buyer), 503, 'VOICE_TRANSCRIPTION_UNAVAILABLE');
  await expectCode(await upload(buyer, wav, 'audio/wav', ''), 400, 'VALIDATION_FAILED');
  await expectCode(await upload(buyer, wav, 'audio/wav', '?provider=groq&mode=multilingual'), 400, 'VALIDATION_FAILED');
  process.env.DEEPGRAM_API_KEY = 'fixture-deepgram';
  assert.deepEqual((await capability()).data, { deepgramEnabled: true, groqEnabled: false });
  process.env.GROQ_API_KEY = 'fixture-groq';
  process.env.GROQ_STT_USD_PER_HOUR = '0.111';
  assert.deepEqual((await capability()).data, { deepgramEnabled: true, groqEnabled: true });

  const realFetch = globalThis.fetch;
  const attempts: { url: URL; init?: RequestInit }[] = [];
  const transcript = 'عايز ٢ كرتونة زيت عباد الشمس';
  let deepgramText = transcript;
  let groqFails = false;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    if (input instanceof URL || (typeof input === 'string' && input.startsWith('https://'))) {
      const url = new URL(input);
      attempts.push({ url, init });
      if (url.hostname === 'api.deepgram.com') {
        return Response.json({
          results: { channels: [{ alternatives: [{ transcript: deepgramText, confidence: 0.8, languages: ['ar'] }] }] },
        });
      }
      assert.equal(url.hostname, 'api.groq.com');
      return groqFails ? new Response(null, { status: 429 }) : Response.json({ text: transcript });
    }
    return realFetch(input, init);
  });
  await expectCode(await upload(buyer, wav, 'audio/mpeg'), 415, 'VOICE_AUDIO_TYPE_UNSUPPORTED');
  await expectCode(await upload(buyer, Buffer.alloc(500000)), 413, 'VOICE_AUDIO_TOO_LARGE');
  await expectCode(await upload(buyer, Buffer.alloc(wav.length)), 422, 'VOICE_AUDIO_INVALID');
  assert.equal(attempts.length, 0);

  const [deepgram, groq] = await Promise.all([upload(buyer), upload(buyer, wav, 'audio/wav', '?provider=groq')]);
  for (const response of [deepgram, groq]) assert.equal(response.status, 200);
  const deepgramResult = routes.voiceTranscription.response.parse(await deepgram.json());
  const groqResult = routes.voiceTranscription.response.parse(await groq.json());
  verifySuccess('/catalog/voice-transcription', 'POST', deepgram.status, deepgramResult);
  assert.equal(deepgramResult.provider, 'deepgram');
  assert.equal(deepgramResult.model, 'nova-3');
  assert.equal(deepgramResult.transcript, transcript);
  assert.equal(deepgramResult.detectedLanguage, 'ar');
  assert.equal(deepgramResult.confidence, 0.8);
  assert.equal(deepgramResult.audioMs, 1000);
  assert.equal(groqResult.provider, 'groq');
  assert.equal(groqResult.model, 'whisper-large-v3');
  assert.equal(groqResult.transcript, transcript);
  assert.equal(groqResult.estimatedCostUsd, 0.000308);
  const deepgramCall = attempts.find(({ url }) => url.hostname === 'api.deepgram.com');
  const groqCall = attempts.find(({ url }) => url.hostname === 'api.groq.com');
  assert.ok(deepgramCall && groqCall);
  assert.equal(deepgramCall.url.pathname, '/v1/listen');
  assert.equal(deepgramCall.url.searchParams.get('language'), 'ar-EG');
  assert.equal(deepgramCall.url.searchParams.get('smart_format'), 'true');
  assert.ok(deepgramCall.url.searchParams.getAll('keyterm').includes('كرتونة'));
  assert.equal(new Headers(deepgramCall.init?.headers).get('Authorization'), 'Token fixture-deepgram');
  assert.deepEqual(deepgramCall.init?.body, new Uint8Array(wav));
  assert.equal(groqCall.url.pathname, '/openai/v1/audio/transcriptions');
  const form = groqCall.init?.body;
  assert.ok(form instanceof FormData);
  assert.equal(form.get('language'), 'ar');
  assert.equal(form.get('model'), 'whisper-large-v3');
  const groqAudio = form.get('file');
  assert.ok(groqAudio instanceof Blob);
  assert.deepEqual(Buffer.from(await groqAudio.arrayBuffer()), wav);

  const mixed = await upload(buyer, wav, 'audio/wav', '?provider=deepgram&mode=multilingual');
  await mixed.json();
  assert.equal(mixed.status, 200);
  const mixedUrl = attempts.at(-1)?.url;
  assert.equal(mixedUrl?.searchParams.get('language'), 'multi');
  assert.deepEqual(mixedUrl?.searchParams.getAll('language_hint'), ['ar', 'en']);
  const suggestions = await request('/catalog/voice-search', { method: 'POST', tokens: buyer, body: { transcript } });
  assert.equal(suggestions.data.lines[0].candidates[0].id, ids.oil);
  const mixedOrder = 'محتاج ten cartons of زيت عباد الشمس إزاز واحد لتر';
  const parsedOrder = await request('/catalog/voice-search', {
    method: 'POST',
    tokens: buyer,
    body: { transcript: mixedOrder },
  });
  const [line] = parsedOrder.data.lines;
  assert.equal(line.source, mixedOrder);
  assert.equal(line.quantity, 10);
  assert.equal(line.unit, 'carton');
  assert.equal(line.size, 'واحد لتر');
  assert.equal(line.packaging, 'glass');
  assert.equal(line.candidates[0].id, ids.oil);
  deepgramText = '';
  await expectCode(await upload(buyer), 422, 'VOICE_TRANSCRIPT_EMPTY');
  groqFails = true;
  const beforeError = attempts.length;
  await expectCode(await upload(buyer, wav, 'audio/wav', '?provider=groq'), 429, 'VOICE_TRANSCRIPTION_BUSY');
  assert.equal(attempts.length, beforeError + 1);
  await db.query("UPDATE login_limits SET attempts = 30 WHERE key LIKE 'voice:deepgram:%'");
  const beforeLimit = attempts.length;
  await expectCode(await upload(buyer), 429, 'VOICE_TRANSCRIPTION_BUSY');
  assert.equal(attempts.length, beforeLimit);
}

void test('database readiness, request validation and organization approval', async () => {
  assert.equal((await request('/health')).status, 200);
  assert.equal((await request('/cart')).status, 401);
  const pending = await login('pending', 'pending-market');
  assert.equal((await request('/me', { tokens: pending })).data.approval, 'pending');
  const org = await request('/organizations/current', { tokens: pending });
  assert.equal(org.data.id, ids.pending);
  assert.equal(org.data.approval, 'pending');
  assert.equal((await request('/catalog/products', { tokens: pending })).data.code, 'BUSINESS_APPROVAL_REQUIRED');
  assert.equal((await compare(pending)).data.code, 'BUSINESS_APPROVAL_REQUIRED');
  assert.equal(
    (await request('/organizations/current/profile', { tokens: pending })).data.code,
    'BUSINESS_APPROVAL_REQUIRED',
  );
  assert.equal((await request('/admin/businesses', { tokens: pending })).status, 403);
  const admin = await login('admin', 'moradk-admin');
  const reviewQueue = () => request('/admin/businesses?approval=pending', { tokens: admin });
  const awaitingReview = routes.businesses.response.parse((await reviewQueue()).data).items;
  assert.ok(awaitingReview.some(({ id }) => id === ids.pending));
  const approved = await request('/admin/businesses/' + ids.pending + '/approval', {
    method: 'POST',
    tokens: admin,
    body: { state: 'approved', reason: 'Test reviewed' },
  });
  assert.equal(approved.data.approval, 'approved');
  assert.ok(!routes.businesses.response.parse((await reviewQueue()).data).items.some(({ id }) => id === ids.pending));
  assert.equal((await request('/catalog/products/' + ids.oil, { tokens: pending })).data.id, ids.oil);
  assert.equal((await request('/catalog/products?limit=1', { tokens: pending })).data.nextOffset, 1);
  assert.equal(
    (await request('/catalog/products?limit=1&limit=2', { tokens: pending })).data.code,
    'VALIDATION_FAILED',
  );
  const { rows } = await db.query(
    'SELECT reviewer_id FROM business_approvals WHERE organization_id = $1 ORDER BY id DESC LIMIT 1',
    [ids.pending],
  );
  assert.ok(rows[0].reviewer_id);
});

void test('compare ranks delivered cost and matches checkout for the same offer, address and quantity', async () => {
  const buyer = await login('buyer', 'dokki-market');
  const cartBefore = await request('/cart', { tokens: buyer });
  await db.query(
    "UPDATE coverage SET shipping_minor = 20000, free_shipping_from_minor = NULL WHERE supplier_id = $1 AND zone_code = 'dokki'",
    [ids.otherSupplier],
  );
  try {
    const result = await compare(buyer);
    assert.equal(result.status, 200);
    const comparison = routes.compareOffers.response.parse(result.data);
    assert.equal(comparison.availabilityPromise, 'supplier_confirmation');
    assert.deepEqual(
      comparison.options.map((option) => [option.offerId, option.packs, option.totals.totalMinor]),
      [
        [ids.oilCarton, 2, 232500],
        [ids.oilBundle, 4, 244352],
      ],
    );
    assert.ok(comparison.options[1].totalMinor < comparison.options[0].totalMinor);
    assert.deepEqual((await request('/cart', { tokens: buyer })).data, cartBefore.data);
    for (const option of comparison.options) {
      assert.equal((await line(buyer, option.offerId, option.packs, true)).status, 200);
      const priced = await quote(buyer);
      assert.equal(priced.status, 201);
      assert.deepEqual(routes.quote.response.parse(priced.data).snapshot.totals, option.totals);
    }
  } finally {
    await db.query(
      "UPDATE coverage SET shipping_minor = 3500, free_shipping_from_minor = 160000 WHERE supplier_id = $1 AND zone_code = 'dokki'",
      [ids.otherSupplier],
    );
    await line(buyer, ids.oilCarton, 0);
    await line(buyer, ids.oilBundle, 0);
  }
});

void test('basket comparison ranks complete exact-pack baskets and matches checkout without changing the cart', async (t) => {
  const buyer = await login('buyer', 'dokki-market');
  const basket = (addressId: string = ids.address, tokens: Tokens = buyer) =>
    request('/recommendations/basket', { method: 'POST', tokens, body: { addressId } });
  const strategies = (addressId: string = ids.address, allowMultipleSuppliers = false) =>
    request('/recommendations/strategies', {
      method: 'POST',
      tokens: buyer,
      body: { addressId, allowMultipleSuppliers, strategy: 'fastest' },
    });
  assert.equal(
    (await request('/recommendations/basket', { method: 'POST', body: { addressId: ids.address } })).status,
    401,
  );
  assert.equal((await basket(ids.otherAddress)).data.code, 'ADDRESS_NOT_FOUND');
  assert.equal((await basket()).data.code, 'CART_EMPTY');
  assert.equal((await strategies(ids.otherAddress)).data.code, 'ADDRESS_NOT_FOUND');
  assert.equal((await strategies()).data.code, 'CART_EMPTY');
  assert.equal((await request('/recommendations/strategies', { method: 'POST' })).status, 401);

  const alternatives: string[] = [];
  async function alternative(original: string, priceMinor: number) {
    const {
      rows: [offer],
    } = await db.query<{ id: string }>(
      `INSERT INTO supplier_offers (supplier_id, variant_id, sale_unit, units_per_pack,
        minimum_packs, increment_packs, tax_basis_points, tax_included)
      SELECT $1, variant_id, sale_unit, units_per_pack, minimum_packs, increment_packs, tax_basis_points, tax_included
      FROM supplier_offers WHERE id = $2 RETURNING id`,
      [ids.otherSupplier, original],
    );
    alternatives.push(offer.id);
    await db.query('INSERT INTO offer_price_tiers VALUES ($1, 1, $2)', [offer.id, priceMinor]);
    await db.query("INSERT INTO availability_records VALUES ($1, true, now(), now() + interval '1 day')", [offer.id]);
    return offer.id;
  }

  try {
    assert.equal((await line(buyer, ids.oilCarton, 2)).status, 200);
    assert.equal((await line(buyer, ids.riceBag, 1)).status, 200);
    const before = routes.cart.response.parse((await request('/cart', { tokens: buyer })).data);
    const oil = await alternative(ids.oilCarton, 100000);
    const inputs = await app.get(Catalog).basketCandidates(ids.buyer, ids.address);
    assert.equal(inputs.lineCount, 2);
    assert.deepEqual(
      inputs.candidates.filter((c) => c.supplierId === ids.otherSupplier).map((c) => [c.line.offerId, c.line.packs]),
      [[oil, 2]],
    );
    const proposal = [
      { requestedOfferId: ids.oilCarton, offerId: oil },
      { requestedOfferId: ids.riceBag, offerId: ids.riceBag },
    ];
    const testInput = {
      ...inputs,
      candidates: inputs.candidates.map((c) => ({
        ...c,
        counted: true,
        terms: { ...c.terms, minimumSubtotalMinor: 0, shippingMinor: 3000, freeShippingFromMinor: null },
      })),
    };
    assert.equal(evaluateAllocation(inputs, proposal, inputs.generatedAt), null);
    const splitQuote = evaluateAllocation(testInput, proposal, inputs.generatedAt);
    assert.ok(splitQuote);
    assert.equal(splitQuote.shipments.length, 2);
    assert.equal(
      splitQuote.totalMinor,
      6000 + splitQuote.shipments.reduce((sum, shipment) => sum + shipment.lines[0].totalMinor, 0),
    );
    assert.equal(evaluateAllocation(testInput, [proposal[0], proposal[0]], inputs.generatedAt), null);
    assert.equal(evaluateAllocation(testInput, proposal.slice(1), inputs.generatedAt), null);
    assert.equal(evaluateAllocation(testInput, proposal, new Date('2100-01-01')), null);
    assert.equal(
      evaluateAllocation(
        {
          ...testInput,
          candidates: testInput.candidates.map((c) => ({
            ...c,
            terms: { ...c.terms, minimumSubtotalMinor: 99999999 },
          })),
        },
        proposal,
        inputs.generatedAt,
      ),
      null,
    );
    const partial = routes.compareBasket.response.parse((await basket()).data);
    assert.deepEqual(
      partial.options.map(({ supplierId }) => supplierId),
      [ids.supplier],
    );

    const rice = await alternative(ids.riceBag, 20000);
    const {
      rows: [deadline],
    } = await db.query<{ expiresAt: Date }>(
      `UPDATE supplier_offers SET valid_until = now() + interval '5 minutes'
      WHERE id = $1 RETURNING valid_until AS "expiresAt"`,
      [oil],
    );
    const comparison = routes.compareBasket.response.parse((await basket()).data);
    assert.equal(comparison.cartRevision, before.revision);
    assert.equal(comparison.addressId, ids.address);
    assert.equal(comparison.availabilityPromise, 'supplier_confirmation');
    assert.equal(comparison.options[0].expiresAt, deadline.expiresAt.toISOString());
    assert.deepEqual(
      comparison.options.map(({ supplierId, totals }) => [supplierId, totals.totalMinor, totals.shippingMinor]),
      [
        [ids.otherSupplier, 220000, 0],
        [ids.supplier, 259500, 0],
      ],
    );
    assert.deepEqual(
      comparison.options[0].lines.map(({ offerId, packs }) => [offerId, packs]),
      [
        [oil, 2],
        [rice, 1],
      ],
    );
    const quoted = routes.quote.response.parse((await quote(buyer)).data);
    // Isolate a two-supplier confirmation group without placing a split order.
    await db.tx(async (c) => {
      await c.query('SAVEPOINT fixture');
      await c.query('UPDATE availability_records SET stock_packs=3 WHERE offer_id=ANY($1::uuid[])', [
        [oil, ids.riceBag],
      ]);
      const lines = [
        { offerId: oil, packs: 2 },
        { offerId: ids.riceBag, packs: 1 },
      ];
      await holdStock(c, ids.buyer, quoted.id, lines);
      await c.query('UPDATE availability_records SET available=false WHERE offer_id=$1', [ids.riceBag]);
      const refused = await confirmGroup(c, quoted.id, () => commitStock(c, quoted.id, lines));
      assert.ok(refused instanceof Error);
      assert.equal(
        (await c.query("SELECT 1 FROM stock_holds WHERE quote_id=$1 AND state='held'", [quoted.id])).rowCount,
        0,
      );
      await c.query('UPDATE availability_records SET available=true WHERE offer_id=$1', [ids.riceBag]);
      await c.query('DELETE FROM stock_holds WHERE quote_id=$1', [quoted.id]);
      await holdStock(c, ids.buyer, quoted.id, lines);
      await commitStock(c, quoted.id, lines);
      await restoreStock(c, quoted.id);
      await restoreStock(c, quoted.id);
      assert.equal(
        (
          await c.query('SELECT 1 FROM availability_records WHERE offer_id=ANY($1::uuid[]) AND stock_packs=3', [
            [oil, ids.riceBag],
          ])
        ).rowCount,
        2,
      );
      await c.query('ROLLBACK TO fixture');
    });
    assert.deepEqual(quoted.snapshot.totals, comparison.options[1].totals);
    assert.deepEqual((await request('/cart', { tokens: buyer })).data, before);

    await db.query("UPDATE coverage SET delivery_days = 4 WHERE supplier_id = $1 AND zone_code = 'dokki'", [
      ids.otherSupplier,
    ]);
    const ranked = await strategies();
    assert.equal(ranked.status, 200);
    const choices = routes.basketStrategies.response.parse(ranked.data);
    assert.equal(choices.preselectedStrategy, 'fastest');
    assert.equal(choices.cartRevision, before.revision);
    assert.equal(choices.snapshotExpiresAt, deadline.expiresAt.toISOString());
    assert.equal(choices.availabilityPromise, 'supplier_confirmation');
    const [cheapest, fastest, balanced, split] = choices.results;
    assert.ok(cheapest.available && fastest.available);
    assert.equal(cheapest.strategy, 'lowest_total_cost');
    assert.equal(cheapest.totalProductCost, '2200.00');
    assert.equal(cheapest.deliveryCost, '0.00');
    assert.equal(cheapest.totalCost, '2200.00');
    assert.deepEqual(
      cheapest.items.map(({ supplierId, offerId, lineTotal }) => [supplierId, offerId, lineTotal]),
      [
        [ids.otherSupplier, oil, '2000.00'],
        [ids.otherSupplier, rice, '200.00'],
      ],
    );
    assert.equal(fastest.strategy, 'fastest');
    assert.equal(fastest.deliveryDays, 2);
    assert.equal(fastest.totalCost, '2595.00');
    assert.ok(fastest.items.every(({ supplierId }) => supplierId === ids.supplier));
    assert.deepEqual(balanced, { strategy: 'balanced', available: false, unavailableReason: 'RANKING_NOT_CONFIGURED' });
    assert.deepEqual(split, {
      strategy: 'best_combination',
      available: false,
      unavailableReason: 'MULTI_SUPPLIER_DISABLED',
    });
    const multiple = routes.basketStrategies.response.parse((await strategies(ids.address, true)).data);
    assert.ok(multiple.recommendationId);
    assert.equal(multiple.snapshotExpiresAt, choices.snapshotExpiresAt);
    assert.deepEqual(multiple.results[0], cheapest);
    assert.deepEqual(multiple.results[2], balanced);
    // This supplier has no earlier deadline, so each query starts its own ten-minute window.
    assert.deepEqual(multiple.results[1], {
      ...fastest,
      snapshotExpiresAt: new Date(Date.parse(multiple.generatedAt) + 600_000).toISOString(),
    });
    assert.deepEqual(multiple.results[3], {
      strategy: 'best_combination',
      available: false,
      unavailableReason: 'OPTIMIZATION_UNAVAILABLE',
    });
    assert.ok(choices.recommendationId);
    const snapshotPath = `/recommendations/${choices.recommendationId}`;
    const feedback = (path: string, strategy: 'lowest_total_cost' | 'fastest' | 'balanced', tokens: Tokens = buyer) =>
      request(path + '/feedback', { method: 'POST', tokens, body: { strategy } });
    const other = await login('buyer2', 'giza-market');
    assert.equal((await request(snapshotPath, { tokens: other })).status, 404);
    assert.equal((await feedback(snapshotPath, 'fastest', other)).status, 404);
    assert.equal((await request(snapshotPath)).status, 401);
    assert.equal((await feedback(snapshotPath, 'balanced')).data.code, 'RECOMMENDATION_STRATEGY_UNAVAILABLE');
    await db.query('UPDATE offer_price_tiers SET unit_price_minor = 110000 WHERE offer_id = $1', [oil]);
    try {
      const saved = await request(snapshotPath, { tokens: buyer });
      assert.equal(saved.status, 200);
      assert.deepEqual(routes.recommendation.response.parse(saved.data), choices);
    } finally {
      await db.query('UPDATE offer_price_tiers SET unit_price_minor = 100000 WHERE offer_id = $1', [oil]);
    }

    const [first, retry] = await Promise.all([feedback(snapshotPath, 'fastest'), feedback(snapshotPath, 'fastest')]);
    assert.equal(first.status, 200);
    assert.deepEqual(retry, first);
    assert.equal((await feedback(snapshotPath, 'lowest_total_cost')).data.code, 'RECOMMENDATION_ALREADY_SELECTED');
    assert.deepEqual((await request(snapshotPath, { tokens: buyer })).data.selection, first.data);

    let recordInput!: (body: string) => void;
    const shadowInput = new Promise<string>((resolve) => {
      recordInput = resolve;
    });
    const upstream = createServer(async (incoming, response) => {
      if (incoming.method !== 'POST' || incoming.url !== '/v1/topsis') {
        response.writeHead(404).end();
        return;
      }
      incoming.setEncoding('utf8');
      const chunks: string[] = [];
      for await (const chunk of incoming) chunks.push(chunk);
      recordInput(chunks.join(''));
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ algorithmVersion: 'single-supplier-topsis-v1', selectedIndex: 0 }));
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    t.after(() => {
      upstream.closeAllConnections();
      return new Promise<void>((resolve) => upstream.close(() => resolve()));
    });
    const shadowAddress = upstream.address();
    assert.ok(shadowAddress && typeof shadowAddress !== 'string');
    process.env.RECOMMENDATION_TOPSIS_PORT = String(shadowAddress.port);
    process.env.RECOMMENDATION_RANKING_POLICY = JSON.stringify({
      version: 'fixture-v1',
      costWeightBps: 2000,
      deliveryWeightBps: 8000,
    });
    const weightedApp = await createApp().finally(() => {
      delete process.env.RECOMMENDATION_RANKING_POLICY;
      delete process.env.RECOMMENDATION_TOPSIS_PORT;
    });
    try {
      await weightedApp.listen(0, '127.0.0.1');
      const response = await fetch((await weightedApp.getUrl()) + '/api/v1/recommendations/strategies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers(buyer) },
        body: JSON.stringify({ addressId: ids.address, allowMultipleSuppliers: false }),
      });
      assert.equal(response.status, 200);
      const stored = routes.basketStrategies.response.parse(await response.json());
      const weighted = stored.results[2];
      assert.ok(weighted.available && weighted.rankingMethod === 'weighted');
      assert.equal(weighted.rankingPolicyVersion, 'fixture-v1');
      assert.deepEqual(weighted.rankingWeights, { costWeightBps: 2000, deliveryWeightBps: 8000 });
      assert.equal(weighted.totalCost, '2595.00');
      assert.ok(stored.recommendationId);
      const input = await Promise.race([shadowInput, delay(2000, null, { ref: false })]);
      assert.ok(input, 'TOPSIS shadow did not receive the eligible basket');
      assert.deepEqual(JSON.parse(input), {
        criteriaVersion: 'single-supplier-cost-delivery-v1',
        costWeightBps: 2000,
        deliveryWeightBps: 8000,
        candidates: [
          { totalMinor: 220000, deliveryDays: 4 },
          { totalMinor: 259500, deliveryDays: 2 },
        ],
      });
      // The first app has no policy and reads the versioned result from PostgreSQL.
      assert.deepEqual((await request(`/recommendations/${stored.recommendationId}`, { tokens: buyer })).data, stored);
      await db.query(
        `UPDATE recommendation_snapshots SET payload = payload #- '{results,2,rankingWeights}' WHERE id = $1`,
        [stored.recommendationId],
      );
      const legacy = await request(`/recommendations/${stored.recommendationId}`, { tokens: buyer });
      assert.equal(legacy.status, 200);
      const legacyWeighted = routes.basketStrategies.response.parse(legacy.data).results[2];
      assert.ok(legacyWeighted.available && legacyWeighted.rankingMethod === 'weighted');
      assert.equal(legacyWeighted.rankingWeights, undefined);
      assert.equal(legacyWeighted.rankingPolicyVersion, 'fixture-v1');
    } finally {
      await weightedApp.close();
    }

    const unselectedPath = async () => {
      const id = routes.basketStrategies.response.parse((await strategies()).data).recommendationId;
      assert.ok(id);
      return { id, path: `/recommendations/${id}` };
    };
    const competing = await unselectedPath();
    const selections = await Promise.all([
      feedback(competing.path, 'fastest'),
      feedback(competing.path, 'lowest_total_cost'),
    ]);
    assert.deepEqual(
      selections.map(({ status }) => status).sort((a, b) => a - b),
      [200, 409],
    );
    const winner = selections.find(({ status }) => status === 200);
    assert.deepEqual((await request(competing.path, { tokens: buyer })).data.selection, winner?.data);

    const moved = await unselectedPath();
    await db.query("UPDATE addresses SET zone_code = 'giza' WHERE id = $1", [ids.address]);
    try {
      assert.equal((await feedback(moved.path, 'fastest')).data.code, 'RECOMMENDATION_INPUT_CHANGED');
    } finally {
      await db.query("UPDATE addresses SET zone_code = 'dokki' WHERE id = $1", [ids.address]);
    }

    const stale = await unselectedPath();
    assert.equal((await line(buyer, ids.riceBag, 2)).status, 200);
    assert.equal((await feedback(stale.path, 'fastest')).data.code, 'RECOMMENDATION_INPUT_CHANGED');
    assert.equal((await line(buyer, ids.riceBag, 1)).status, 200);

    const expired = await unselectedPath();
    await db.query(
      `UPDATE recommendation_snapshots SET generated_at = now() - interval '2 minutes',
      expires_at = now() - interval '1 minute' WHERE id = $1`,
      [expired.id],
    );
    assert.equal((await request(expired.path, { tokens: buyer })).status, 410);
    assert.equal((await feedback(expired.path, 'fastest')).status, 410);
    await pruneRecommendationSnapshots(db);
    assert.equal((await request(expired.path, { tokens: buyer })).status, 404);
    assert.equal((await request(snapshotPath, { tokens: buyer })).status, 200);

    await db.query('UPDATE availability_records SET available = false WHERE offer_id = $1', [oil]);
    const unavailable = routes.compareBasket.response.parse((await basket()).data);
    assert.deepEqual(
      unavailable.options.map(({ supplierId }) => supplierId),
      [ids.supplier],
    );
    await db.query('UPDATE availability_records SET available = false WHERE offer_id = $1', [ids.oilCarton]);
    const noCompleteBasket = routes.basketStrategies.response.parse((await strategies()).data);
    assert.equal(noCompleteBasket.snapshotExpiresAt, null);
    assert.equal(noCompleteBasket.recommendationId, null);
    assert.deepEqual(noCompleteBasket.results.slice(0, 2), [
      { strategy: 'lowest_total_cost', available: false, unavailableReason: 'NO_FEASIBLE_SINGLE_SUPPLIER' },
      { strategy: 'fastest', available: false, unavailableReason: 'NO_FEASIBLE_SINGLE_SUPPLIER' },
    ]);
  } finally {
    await db.query('UPDATE availability_records SET available = true WHERE offer_id = $1', [ids.oilCarton]);
    await db.query("UPDATE coverage SET delivery_days = 1 WHERE supplier_id = $1 AND zone_code = 'dokki'", [
      ids.otherSupplier,
    ]);
    await line(buyer, ids.oilCarton, 0);
    await line(buyer, ids.riceBag, 0);
    await db.query('DELETE FROM supplier_offers WHERE id = ANY($1::uuid[])', [alternatives]);
  }
});

void test('compare enforces address scope, exact packs, availability and deterministic ties', async () => {
  const buyer = await login('buyer', 'dokki-market');
  const gizaBuyer = await login('buyer2', 'giza-market');
  const supplier = await login('supplier', 'nile-wholesale');
  assert.equal((await compare(undefined)).status, 401);
  assert.equal((await compare(supplier)).status, 403);
  assert.equal((await compare(buyer, 24, ids.otherAddress)).data.code, 'ADDRESS_NOT_FOUND');
  const giza = routes.compareOffers.response.parse((await compare(gizaBuyer, 24, ids.otherAddress)).data);
  assert.deepEqual(
    giza.options.map((option) => option.offerId),
    [ids.oilCarton],
  );
  assert.equal((await compare(buyer, 1.5)).status, 400);
  assert.deepEqual(routes.compareOffers.response.parse((await compare(buyer, 18)).data).options, []);

  const ranked = async () => routes.compareOffers.response.parse((await compare(buyer)).data);
  await db.query(
    "UPDATE coverage SET shipping_minor = 8148, free_shipping_from_minor = NULL WHERE supplier_id = $1 AND zone_code = 'dokki'",
    [ids.otherSupplier],
  );
  try {
    assert.deepEqual(
      (await ranked()).options.map((option) => option.offerId),
      [ids.oilBundle, ids.oilCarton],
    );
    await db.query("UPDATE coverage SET delivery_days = 2 WHERE supplier_id = $1 AND zone_code = 'dokki'", [
      ids.otherSupplier,
    ]);
    assert.deepEqual(
      (await ranked()).options.map((option) => option.offerId),
      [ids.oilCarton, ids.oilBundle],
    );

    const {
      rows: [deadline],
    } = await db.query<{ valid_until: Date }>(
      "UPDATE supplier_offers SET valid_until = now() + interval '5 minutes' WHERE id = $1 RETURNING valid_until",
      [ids.oilCarton],
    );
    const quoted = (await ranked()).options[0];
    assert.equal(quoted.expiresAt, deadline.valid_until.toISOString());
    await db.query(
      "UPDATE availability_records SET observed_at = now() - interval '2 days', expires_at = now() - interval '1 day' WHERE offer_id = $1",
      [ids.oilBundle],
    );
    assert.deepEqual(
      (await ranked()).options.map((option) => option.offerId),
      [ids.oilCarton],
    );
    await db.query("UPDATE supplier_offers SET valid_until = now() - interval '1 minute' WHERE id = $1", [
      ids.oilCarton,
    ]);
    assert.deepEqual((await ranked()).options, []);
  } finally {
    await db.query(
      "UPDATE coverage SET shipping_minor = 3500, free_shipping_from_minor = 160000, delivery_days = 1 WHERE supplier_id = $1 AND zone_code = 'dokki'",
      [ids.otherSupplier],
    );
    await db.query('UPDATE supplier_offers SET valid_until = NULL WHERE id = $1', [ids.oilCarton]);
    await db.query(
      "UPDATE availability_records SET observed_at = now(), expires_at = now() + interval '7 days' WHERE offer_id = $1",
      [ids.oilBundle],
    );
  }
});

void test('sessions rotate once and logout revokes refreshed access', async () => {
  const original = await login('buyer2', 'giza-market');
  const responses = await Promise.all(
    [1, 2].map(() =>
      request('/auth/refresh', {
        method: 'POST',
        body: { refreshToken: original.refreshToken },
      }),
    ),
  );
  assert.deepEqual(
    responses.map(({ status }) => status).sort((a, b) => a - b),
    [200, 401],
  );
  const rotated = routes.login.response.parse(responses.find((result) => result.status === 200)?.data);
  assert.equal((await request('/me', { tokens: original })).status, 401);
  assert.equal((await request('/me', { tokens: rotated })).status, 200);
  await request('/auth/logout', { method: 'POST', body: { refreshToken: rotated.refreshToken } });
  assert.equal((await request('/me', { tokens: rotated })).status, 401);
});

void test('dual-supplier catalog, address isolation, cart replacement and checkout coverage', async () => {
  const buyer = await login('buyer', 'dokki-market');
  const found = await request('/catalog/products?search=sunflower', { tokens: buyer });
  assert.deepEqual(
    found.data.items.map((product: { id: string }) => product.id),
    [ids.oil],
  );
  const offers = await request('/catalog/products/' + ids.oil + '/offers', { tokens: buyer });
  assert.equal(offers.data.items.length, 3);
  assert.equal(
    (await request('/catalog/products/' + ids.oil + '/offers?addressId=' + ids.otherAddress, { tokens: buyer })).status,
    404,
  );
  assert.equal((await line(buyer, ids.oilBundle, 3)).data.code, 'INVALID_PACK_QUANTITY');
  assert.equal((await line(buyer, ids.oilCarton, 2)).status, 200);
  assert.equal((await line(buyer, ids.oilBundle, 2)).data.code, 'DIFFERENT_SUPPLIER');
  assert.equal((await line(buyer, ids.oilBundle, 2, true)).data.lines[0].offerId, ids.oilBundle);
  assert.equal((await quote(buyer, ids.otherAddress)).data.code, 'ADDRESS_NOT_FOUND');
  const added = await request('/organizations/current/addresses', {
    method: 'POST',
    tokens: buyer,
    body: { zoneCode: 'giza', label: 'فرع', details: 'شارع الاختبار' },
  });
  assert.equal(added.status, 201);
  assert.equal((await quote(buyer, added.data.id)).data.code, 'COVERAGE_UNAVAILABLE');
  await line(buyer, ids.oilBundle, 0);
  assert.equal((await quote(buyer)).data.code, 'CART_EMPTY');
});

async function verifyCompetingHolds(a: Tokens, b: Tokens, supplier: Tokens) {
  for (const buyer of [a, b]) assert.equal((await line(buyer, ids.oilCarton, 2, true)).status, 200);
  const report = (stockPacks: number) =>
    request('/supplier/offers/' + ids.oilCarton, {
      method: 'PUT',
      tokens: supplier,
      body: {
        minimumPacks: 2,
        incrementPacks: 1,
        available: true,
        stockPacks,
        tiers: [
          { fromPacks: 2, unitPriceMinor: 117000 },
          { fromPacks: 5, unitPriceMinor: 110000 },
        ],
      },
    });
  assert.equal((await report(2)).status, 200);
  try {
    const results = await Promise.all([quote(a), quote(b, ids.otherAddress)]);
    assert.deepEqual(
      results.map((r) => r.status).sort((a, b) => a - b),
      [201, 409],
    );
    const winner = results.find((r) => r.status === 201)!;
    const active = await db.query(
      "SELECT 1 FROM stock_holds h JOIN checkout_quotes q ON q.id=h.quote_id WHERE h.quote_id=$1 AND h.state='held' AND h.packs=2 AND q.expires_at-q.created_at BETWEEN interval '599 seconds' AND interval '605 seconds'",
      [winner.data.id],
    );
    assert.equal(active.rowCount, 1);
    const offers = routes.supplierOffers.response.parse((await request('/supplier/offers', { tokens: supplier })).data);
    assert.equal(offers.items.find((o) => o.id === ids.oilCarton)?.stockPacks, 2);
    assert.equal((await report(1)).data.code, 'STOCK_BELOW_HELD');
    await db.query("UPDATE checkout_quotes SET expires_at=now()-interval '1 second' WHERE id=$1", [winner.data.id]);
    const retry = results[0].status === 409 ? await quote(a) : await quote(b, ids.otherAddress);
    assert.equal(retry.status, 201);
    await releaseExpiredStock(db);
    assert.equal(
      (await db.query("SELECT 1 FROM stock_holds WHERE quote_id=$1 AND state='released'", [winner.data.id])).rowCount,
      1,
    );
  } finally {
    await db.query('DELETE FROM stock_holds WHERE offer_id=$1', [ids.oilCarton]);
    await db.query('UPDATE availability_records SET stock_packs=NULL WHERE offer_id=$1', [ids.oilCarton]);
    await db.query('DELETE FROM cart_lines WHERE buyer_id=ANY($1::uuid[])', [[ids.buyer, ids.otherBuyer]]);
  }
}

void test('stale offers and expired or repriced quotes require a new checkout', async () => {
  const buyer = await login('buyer', 'dokki-market');
  const supplier = await login('supplier', 'nile-wholesale');
  assert.equal((await line(buyer, ids.oilCarton, 2)).status, 200);
  const initial = await quote(buyer);
  assert.equal(initial.status, 201, JSON.stringify(initial));
  const priced = routes.quote.response.parse(initial.data);
  assert.equal(priced.snapshot.totals.taxMinor, 28000);
  assert.equal(priced.snapshot.totals.shippingMinor, 4500);
  assert.equal(priced.snapshot.totals.totalMinor, 232500);
  const edit = await request('/supplier/offers/' + ids.oilCarton, {
    method: 'PUT',
    tokens: supplier,
    body: {
      minimumPacks: 2,
      incrementPacks: 1,
      available: true,
      tiers: [
        { fromPacks: 2, unitPriceMinor: 117000 },
        { fromPacks: 5, unitPriceMinor: 110000 },
      ],
    },
  });
  assert.equal(edit.status, 200);
  assert.equal((await place(buyer, initial.data.id, 'repriced-test')).data.code, 'QUOTE_CHANGED');
  const reset = await quote(buyer);
  await db.query("UPDATE checkout_quotes SET expires_at = now() - interval '1 minute' WHERE id = $1", [reset.data.id]);
  assert.equal((await place(buyer, reset.data.id, 'expired-test')).data.code, 'QUOTE_EXPIRED');
  await db.query(
    "UPDATE availability_records SET observed_at = now() - interval '2 days', expires_at = now() - interval '1 day' WHERE offer_id = $1",
    [ids.oilCarton],
  );
  assert.equal((await quote(buyer)).data.code, 'AVAILABILITY_STALE');
  await db.query(
    "UPDATE availability_records SET observed_at = now(), expires_at = now() + interval '1 day' WHERE offer_id = $1",
    [ids.oilCarton],
  );
});

let orderId: string;
void test('atomic COD order, key replay, cross-organization authorization and supplier fulfillment', async () => {
  const buyer = await login('buyer', 'dokki-market');
  const otherBuyer = await login('buyer2', 'giza-market');
  const supplier = await login('supplier', 'nile-wholesale');
  const otherSupplier = await login('supplier2', 'delta-wholesale');
  await verifyCompetingHolds(buyer, otherBuyer, supplier);
  assert.equal((await line(buyer, ids.oilCarton, 5)).status, 200);
  const priced = await quote(buyer);
  assert.equal(priced.status, 201);
  assert.equal(priced.data.snapshot.totals.totalMinor, 550000);
  assert.equal((await place(otherBuyer, priced.data.id, 'other-quote-key')).status, 404);
  const key = 'parallel-order-key';
  // Force an outbox insert failure and verify that no commercial record
  // survives the rollback. The same request can then be submitted again.
  await db.query(`ALTER TABLE outbox_events ADD CONSTRAINT test_fail_event CHECK (event_type <> 'order.placed')`);
  try {
    assert.equal((await place(buyer, priced.data.id, key)).data.code, 'INTERNAL_ERROR');
    assert.equal((await db.query('SELECT 1 FROM orders')).rowCount, 0);
    assert.equal((await db.query('SELECT 1 FROM idempotency_results')).rowCount, 0);
    assert.equal((await request('/cart', { tokens: buyer })).data.lines.length, 1);
  } finally {
    await db.query('ALTER TABLE outbox_events DROP CONSTRAINT test_fail_event');
  }
  const submissions = await Promise.all(Array.from({ length: 5 }, () => place(buyer, priced.data.id, key)));
  assert.ok(
    submissions.every((response) => response.status === 201),
    JSON.stringify(submissions),
  );
  const first = routes.place.response.parse(submissions[0].data);
  orderId = first.id;
  for (const submission of submissions) assert.deepEqual(submission.data, first);
  await db.query("UPDATE checkout_quotes SET expires_at = now() - interval '1 minute' WHERE id = $1", [priced.data.id]);
  const retryAfterExpiry = await place(buyer, priced.data.id, key);
  assert.equal(retryAfterExpiry.status, 201);
  assert.deepEqual(retryAfterExpiry.data, first);
  assert.equal((await place(buyer, ids.tea, key)).data.code, 'IDEMPOTENCY_MISMATCH');
  assert.equal((await place(buyer, priced.data.id, 'other-order-key')).data.code, 'QUOTE_ALREADY_USED');
  assert.equal((await db.query('SELECT 1 FROM orders WHERE quote_id = $1', [priced.data.id])).rowCount, 1);
  assert.equal((await db.query('SELECT 1 FROM outbox_events WHERE order_id = $1', [orderId])).rowCount, 1);
  assert.equal((await request('/cart', { tokens: buyer })).data.lines.length, 0);
  assert.equal((await request('/orders/' + orderId, { tokens: otherBuyer })).status, 404);
  assert.equal(
    (
      await request('/orders/' + orderId + '/cancel', {
        method: 'POST',
        tokens: otherBuyer,
        body: { reason: 'Other buyer' },
      })
    ).status,
    404,
  );
  assert.equal((await request('/supplier/orders', { tokens: otherSupplier })).data.items.length, 0);
  assert.equal((await request('/supplier/orders', { tokens: supplier })).data.items[0].id, orderId);
  const supplierDetail = '/supplier/orders/' + orderId;
  assert.equal((await request(supplierDetail, { tokens: otherSupplier })).status, 404);
  const assigned = routes.supplierOrder.response.parse((await request(supplierDetail, { tokens: supplier })).data);
  assert.deepEqual(assigned.snapshot, first.snapshot);
  assert.deepEqual(
    assigned.events.map(({ state }) => state),
    ['placed'],
  );
  const transition = (tokens: Tokens, state: string) =>
    request('/supplier/orders/' + orderId + '/transitions', {
      method: 'POST',
      tokens,
      body: { state },
    });
  assert.equal((await transition(otherSupplier, 'accepted')).status, 404);
  assert.equal((await transition(supplier, 'delivered')).data.code, 'INVALID_ORDER_TRANSITION');
  for (const state of ['accepted', 'preparing', 'dispatched', 'delivered']) {
    const response = await transition(supplier, state);
    assert.equal(response.data.state, state);
    assert.equal(response.data.paymentState, 'unpaid');
  }
  const final = routes.buyerOrder.response.parse((await request('/orders/' + orderId, { tokens: buyer })).data);
  assert.equal(final.fulfillmentState, 'delivered');
  assert.deepEqual(
    final.events.map((event) => event.state),
    ['placed', 'accepted', 'preparing', 'dispatched', 'delivered'],
  );
  assert.deepEqual(final.snapshot, first.snapshot);
});

void test('recommendation readiness splits on delivery time and counts distinct products per basket', async () => {
  const connection = await db.pool.connect();
  try {
    await connection.query('BEGIN');
    await connection.query(
      "UPDATE order_status_events SET created_at = '2026-01-02T00:00:00Z' WHERE order_id = $1 AND state = 'delivered'",
      [orderId],
    );
    const cutoff = new Date('2026-01-02T00:00:00Z');
    const read = () => recommendationReadiness(connection, cutoff);
    const delivered = { deliveredOrders: 1, multiProductOrders: 0, buyerOrganizations: 1 };
    const empty = { deliveredOrders: 0, multiProductOrders: 0, buyerOrganizations: 0 };
    assert.deepEqual(await read(), {
      splitAt: cutoff.toISOString(),
      beforeSplit: empty,
      fromSplit: delivered,
      popularityBaseline: null,
    });
    const add = (offer: string) => connection.query("INSERT INTO order_lines VALUES ($1, $2, '{}')", [orderId, offer]);
    await add(ids.oilSmall);
    assert.deepEqual((await read()).fromSplit, delivered);
    await add(ids.riceBag);
    assert.deepEqual((await read()).fromSplit, { ...delivered, multiProductOrders: 1 });
    await connection.query(
      "UPDATE order_status_events SET created_at = created_at - interval '1 second' WHERE order_id = $1 AND state = 'delivered'",
      [orderId],
    );
    const older = await read();
    assert.deepEqual(older.beforeSplit, { ...delivered, multiProductOrders: 1 });
    assert.deepEqual(older.fromSplit, empty);
    assert.equal(older.popularityBaseline, null);

    await connection.query('DELETE FROM order_lines WHERE order_id = $1 AND offer_id = $2', [orderId, ids.riceBag]);
    const {
      rows: [heldOut],
    } = await connection.query<{ id: string }>(
      `WITH held_out_quote AS (
        INSERT INTO checkout_quotes (buyer_id, supplier_id, address_id, cart_revision, snapshot, fingerprint, expires_at)
        SELECT q.buyer_id, q.supplier_id, q.address_id, q.cart_revision, q.snapshot, q.fingerprint, q.expires_at
        FROM checkout_quotes q JOIN orders o ON o.quote_id = q.id WHERE o.id = $1
        RETURNING id, buyer_id, supplier_id
      )
      INSERT INTO orders (quote_id, buyer_id, supplier_id, state, fulfillment_state, total_minor, snapshot)
      SELECT q.id, q.buyer_id, q.supplier_id, 'delivered', 'delivered', o.total_minor, o.snapshot
      FROM held_out_quote q JOIN orders o ON o.id = $1 RETURNING id`,
      [orderId],
    );
    await connection.query("INSERT INTO order_lines VALUES ($1, $2, '{}'), ($1, $3, '{}')", [
      heldOut.id,
      ids.oilCarton,
      ids.riceBag,
    ]);
    await connection.query(
      `INSERT INTO order_status_events (order_id, state, actor_id, created_at)
      SELECT $2, 'delivered', actor_id, $3 FROM order_status_events WHERE order_id = $1 AND state = 'delivered'`,
      [orderId, heldOut.id, cutoff],
    );
    assert.deepEqual((await read()).popularityBaseline, {
      topK: 10,
      rankedProducts: 1,
      evaluatedOrders: 1,
      ordersWithHit: 1,
      evaluatedItems: 2,
      matchingItems: 1,
    });
  } finally {
    await connection.query('ROLLBACK');
    connection.release();
  }
});

void test('worker recovers expired leases and dead jobs with one local effect per committed event', async () => {
  const worker = new Outbox(db);
  const [claimed, concurrent] = await Promise.all([worker.claim(), worker.claim()]);
  const events = [...claimed, ...concurrent];
  assert.equal(events.length, 5);
  assert.equal(new Set(events.map(({ id }) => id)).size, 5);
  const [lost, dead, ...rest] = events;
  await db.query("UPDATE outbox_events SET lease_until = now() - interval '1 second' WHERE id = ANY($1::uuid[])", [
    [lost.id, dead.id],
  ]);
  const admin = await login('admin', 'moradk-admin');
  const summarize = () => request('/admin/operations/summary', { tokens: admin });
  const whileLeased = await summarize();
  assert.equal(Date.parse(whileLeased.data.observedAt) - Date.parse(whileLeased.data.ordersFrom), 86_400_000);
  assert.deepEqual(whileLeased.data.outbox, {
    ready: 0,
    scheduled: 0,
    leased: 3,
    expiredLeases: 2,
    dead: 0,
    oldestReadyAt: null,
  });
  assert.equal(whileLeased.data.orders.delivered, 1);
  assert.equal((await request('/admin/operations/summary?hours=169', { tokens: admin })).status, 400);
  await db.query('UPDATE outbox_events SET attempt_limit = attempts WHERE id = $1', [dead.id]);
  assert.equal(await worker.deliver(lost), false);
  for (const event of rest) {
    assert.equal(await worker.deliver(event), true);
    assert.equal(await worker.deliver(event), false);
  }
  const replacement = new Outbox(db);
  await replacement.runOnce();
  const failed = await request('/admin/jobs', { tokens: admin });
  assert.deepEqual((await summarize()).data.outbox, {
    ...whileLeased.data.outbox,
    leased: 0,
    expiredLeases: 0,
    scheduled: 1,
    dead: 1,
  });
  assert.deepEqual(
    failed.data.items.map((job: { id: string }) => job.id),
    [dead.id],
  );
  assert.equal(
    (await request('/admin/jobs/' + dead.id + '/retry', { method: 'POST', tokens: admin, body: {} })).status,
    200,
  );
  await db.query('UPDATE outbox_events SET available_at = now() WHERE id = $1', [lost.id]);
  const ready = (await summarize()).data.outbox;
  assert.equal(ready.ready, 2);
  assert.ok(Date.parse(ready.oldestReadyAt) <= Date.now());
  assert.equal(await replacement.runOnce(), 2);
  assert.equal(await replacement.runOnce(), 0);
  assert.equal((await db.query('SELECT 1 FROM notifications')).rowCount, 5);
  assert.equal((await db.query("SELECT 1 FROM outbox_attempts WHERE result = 'lease_expired'")).rowCount, 2);
  assert.equal((await db.query("SELECT 1 FROM outbox_events WHERE status = 'completed'")).rowCount, 5);

  const subjectId = randomUUID();
  const filter = `/admin/audit-events?action=outbox.retried&subjectId=${subjectId}&limit=1`;
  const audit = (before?: string) => request(filter + (before ? `&before=${before}` : ''), { tokens: admin });
  const appendAuditFixture = async () => {
    const result = await db.query<{ id: string }>(
      `INSERT INTO audit_events (actor_id, organization_id, subject_id, action, details)
      SELECT actor_id, organization_id, $1, action, '{"legacyContact":"fixture@example.test"}'
      FROM audit_events WHERE subject_id = $2 AND action = 'outbox.retried' RETURNING id::text`,
      [subjectId, dead.id],
    );
    return result.rows[0].id;
  };
  const older = await appendAuditFixture();
  const newer = await appendAuditFixture();
  const first = (await audit()).data;
  assert.equal(first.nextBefore, newer);
  assert.deepEqual(Object.keys(first.items[0]).sort(), [
    'action',
    'actorId',
    'createdAt',
    'id',
    'organizationId',
    'subjectId',
  ]);
  assert.equal(first.items[0].id, newer);
  await appendAuditFixture();
  const next = (await audit(first.nextBefore)).data;
  assert.deepEqual(
    next.items.map((entry: { id: string }) => entry.id),
    [older],
  );
  assert.equal(next.nextBefore, null);
  assert.equal((await audit('9223372036854775808')).status, 400);
  assert.deepEqual(
    (await request(`/admin/audit-events?subjectId=${subjectId}&action=business.reviewed`, { tokens: admin })).data,
    { items: [], nextBefore: null },
  );
});

void test('buyer cancellation records one status event and notification under concurrent requests', async () => {
  const buyer = await login('buyer2', 'giza-market');
  assert.equal((await line(buyer, ids.oilCarton, 3, true)).status, 200);
  await db.query('UPDATE availability_records SET stock_packs=3 WHERE offer_id=$1', [ids.oilCarton]);
  const priced = await quote(buyer, ids.otherAddress);
  assert.equal(priced.status, 201);
  const placed = await place(buyer, priced.data.id, 'cancel-fixture-order');
  assert.equal(placed.status, 201);
  assert.equal(
    (await db.query('SELECT 1 FROM availability_records WHERE offer_id=$1 AND stock_packs=0', [ids.oilCarton]))
      .rowCount,
    1,
  );
  const path = '/orders/' + placed.data.id;
  const cancel = () =>
    request(path + '/cancel', { method: 'POST', tokens: buyer, body: { reason: 'Delivery rescheduled' } });

  const responses = await Promise.all([cancel(), cancel()]);
  const cancelled = responses.find(({ status }) => status === 200);
  assert.ok(cancelled);
  assert.equal(cancelled.data.state, 'cancelled');
  assert.equal(
    (await db.query('SELECT 1 FROM availability_records WHERE offer_id=$1 AND stock_packs=3', [ids.oilCarton]))
      .rowCount,
    1,
  );
  await db.query('UPDATE availability_records SET stock_packs=NULL WHERE offer_id=$1', [ids.oilCarton]);
  assert.equal(cancelled.data.paymentState, 'unpaid');
  assert.deepEqual(cancelled.data.snapshot, placed.data.snapshot);
  const conflict = responses.find(({ status }) => status === 409);
  assert.equal(conflict?.data.code, 'INVALID_ORDER_TRANSITION');
  const order = routes.buyerOrder.response.parse((await request(path, { tokens: buyer })).data);
  assert.deepEqual(
    order.events.map(({ state }) => state),
    ['placed', 'cancelled'],
  );
  assert.equal(order.events[1].reason, 'Delivery rescheduled');
  assert.equal(
    (await db.query("SELECT 1 FROM outbox_events WHERE order_id = $1 AND event_type = 'order.cancelled'", [order.id]))
      .rowCount,
    1,
  );
});

void test('admins manage canonical products and suppliers publish and pause listings within their organization', async () => {
  const admin = await login('admin', 'moradk-admin');
  const buyer = await login('buyer', 'dokki-market');
  const supplier = await login('supplier', 'nile-wholesale');
  const otherSupplier = await login('supplier2', 'delta-wholesale');
  const create = (tokens: Tokens, body: object) => request('/admin/catalog/products', { method: 'POST', tokens, body });
  const productInput = {
    name: 'Pilot juice',
    brand: 'Pilot brand',
    category: 'Drinks',
    aliases: ['عصير تجريبي'],
    variants: [{ name: 'One litre', baseUnit: 'L', baseSize: '1' }],
  };
  assert.equal((await create(supplier, productInput)).status, 403);
  const invalidProduct = await create(admin, {
    ...productInput,
    variants: [...productInput.variants, { name: 'Invalid unit', baseUnit: 'unknown', baseSize: '2' }],
  });
  assert.equal(invalidProduct.data.code, 'CATALOG_UNIT_UNKNOWN');
  assert.equal((await request('/catalog/products?search=Pilot%20juice', { tokens: buyer })).data.items.length, 0);

  const creations = await Promise.all([create(admin, productInput), create(admin, productInput)]);
  assert.deepEqual(
    creations.map(({ status }) => status).sort((a, b) => a - b),
    [201, 409],
  );
  const product = routes.productCreate.response.parse(creations.find(({ status }) => status === 201)?.data);
  const variants = () =>
    request('/supplier/catalog/variants?search=' + encodeURIComponent('عصير تجريبي'), {
      tokens: supplier,
    });
  const catalog = routes.supplierVariants.response.parse((await variants()).data);
  assert.deepEqual(
    catalog.items.map(({ id }) => id),
    [product.variants[0].id],
  );

  const offerInput = {
    variantId: product.variants[0].id,
    saleUnit: 'carton',
    unitsPerPack: 6,
    minimumPacks: 2,
    incrementPacks: 1,
    taxBasisPoints: 0,
    taxIncluded: true,
    available: true,
    tiers: [{ fromPacks: 2, unitPriceMinor: 40000 }],
  };
  const publish = (tokens: Tokens, body: object = offerInput) =>
    request('/supplier/offers', { method: 'POST', tokens, body });
  assert.equal((await publish(buyer)).status, 403);
  assert.equal(
    (await publish(supplier, { ...offerInput, tiers: [{ fromPacks: 3, unitPriceMinor: 40000 }] })).data.code,
    'INVALID_PRICE_TIERS',
  );
  const listings = await Promise.all([publish(supplier), publish(supplier)]);
  assert.deepEqual(
    listings.map(({ status }) => status).sort((a, b) => a - b),
    [201, 409],
  );
  const offer = routes.offerCreate.response.parse(listings.find(({ status }) => status === 201)?.data);
  const compareNew = async () =>
    routes.compareOffers.response.parse(
      (
        await request('/recommendations/compare', {
          method: 'POST',
          tokens: buyer,
          body: { addressId: ids.address, variantId: offer.variantId, baseUnits: 12 },
        })
      ).data,
    ).options;
  const changeOffer = (tokens: Tokens, active: boolean) =>
    request('/supplier/offers/' + offer.id + '/status', { method: 'PUT', tokens, body: { active } });
  const changeProduct = (active: boolean) =>
    request('/admin/catalog/products/' + product.id + '/status', { method: 'PUT', tokens: admin, body: { active } });

  assert.deepEqual(
    (await compareNew()).map(({ offerId }) => offerId),
    [offer.id],
  );
  assert.equal((await changeOffer(otherSupplier, false)).status, 404);
  const paused = routes.offerStatus.response.parse((await changeOffer(supplier, false)).data);
  assert.equal(paused.version, offer.version + 1);
  const supplierList = routes.supplierOffers.response.parse(
    (await request('/supplier/offers', { tokens: supplier })).data,
  );
  assert.equal(supplierList.items.find(({ id }) => id === offer.id)?.active, false);
  assert.deepEqual(await compareNew(), []);
  assert.equal((await changeOffer(supplier, true)).status, 200);
  assert.equal((await compareNew()).length, 1);

  assert.equal((await changeProduct(false)).status, 200);
  assert.deepEqual(routes.supplierVariants.response.parse((await variants()).data).items, []);
  assert.deepEqual(await compareNew(), []);
  assert.equal((await publish(supplier)).data.code, 'VARIANT_NOT_FOUND');
  assert.equal((await changeProduct(true)).status, 200);
  assert.equal((await compareNew()).length, 1);
  const audits = await db.query<{ action: string }>(
    'SELECT action FROM audit_events WHERE subject_id IN ($1, $2) ORDER BY id',
    [product.id, offer.id],
  );
  assert.deepEqual(
    audits.rows.map(({ action }) => action),
    [
      'catalog.product_created',
      'offer.created',
      'offer.status_changed',
      'offer.status_changed',
      'catalog.product_status_changed',
      'catalog.product_status_changed',
    ],
  );
});

void test('approved businesses manage only their own profiles and buyers manage active delivery addresses', async () => {
  const buyer = await login('buyer2', 'giza-market');
  const supplier = await login('supplier2', 'delta-wholesale');
  const admin = await login('admin', 'moradk-admin');
  const profile = '/organizations/current/profile';
  const contacts = {
    name: 'Updated Giza Market',
    contactEmail: 'orders@example.test',
    contactPhone: '+20 100 123 4567',
  };
  const saveProfile = (tokens: Tokens, body: object = contacts) => request(profile, { method: 'PUT', tokens, body });
  assert.equal((await request(profile)).status, 401);
  assert.equal((await saveProfile(admin)).status, 403);
  assert.equal((await saveProfile(buyer, { ...contacts, approval: 'approved' })).status, 400);
  assert.equal((await saveProfile(buyer)).status, 200);
  const saved = routes.businessProfile.response.parse((await request(profile, { tokens: buyer })).data);
  assert.deepEqual(saved, { ...contacts, id: ids.otherBuyer, slug: 'giza-market', approval: 'approved' });
  assert.equal((await request(profile, { tokens: supplier })).data.id, ids.otherSupplier);
  assert.equal((await request(profile, { tokens: supplier })).data.contactEmail, null);
  const addresses = '/organizations/current/addresses';
  const address = { zoneCode: 'dokki', label: 'Second shop', details: 'Address for delivery' };
  const create = () => request(addresses, { method: 'POST', tokens: buyer, body: address });
  const list = async () => routes.addresses.response.parse((await request(addresses, { tokens: buyer })).data);
  const select = (id: string) => request(`${addresses}/${id}/default`, { method: 'PUT', tokens: buyer });
  const archive = (id: string) => request(`${addresses}/${id}`, { method: 'DELETE', tokens: buyer });
  const edit = (id: string, body: object) => request(`${addresses}/${id}`, { method: 'PUT', tokens: buyer, body });

  assert.equal((await list())[0].isDefault, true);
  const created = await create();
  assert.equal(created.status, 201);
  const added = routes.addAddress.response.parse(created.data);
  assert.equal(added.isDefault, false);
  assert.equal((await edit(ids.address, address)).status, 404);
  assert.equal((await select(ids.address)).status, 404);
  assert.equal((await archive(ids.address)).status, 404);
  assert.equal((await edit(added.id, { ...address, zoneCode: 'unknown-zone' })).data.code, 'DELIVERY_ZONE_UNKNOWN');
  assert.equal((await edit(added.id, { ...address, details: 'Edited address' })).data.details, 'Edited address');
  const selections = await Promise.all([select(added.id), select(ids.otherAddress)]);
  assert.deepEqual(
    selections.map(({ status }) => status),
    [200, 200],
  );
  assert.equal((await list()).filter(({ isDefault }) => isDefault).length, 1);
  assert.equal((await select(added.id)).status, 200);
  assert.equal((await list())[0].id, added.id);
  assert.equal((await archive(added.id)).status, 200);
  assert.equal((await compare(buyer, 24, added.id)).data.code, 'ADDRESS_NOT_FOUND');
  assert.equal(
    (await request(`/catalog/products/${ids.oil}/offers?addressId=${added.id}`, { tokens: buyer })).status,
    404,
  );
  assert.equal((await list())[0].id, ids.otherAddress);
  assert.equal((await archive(ids.otherAddress)).status, 200);
  assert.deepEqual(await list(), []);
  assert.equal((await create()).data.isDefault, true);

  const audit = await db.query<{ action: string; details: object }>(
    `SELECT action, details FROM audit_events WHERE organization_id = $1 AND subject_id IN ($1, $2) ORDER BY id`,
    [ids.otherBuyer, added.id],
  );
  assert.deepEqual(audit.rows, [
    { action: 'business.profile_updated', details: {} },
    { action: 'address.created', details: {} },
    { action: 'address.updated', details: {} },
    { action: 'address.default_changed', details: {} },
    { action: 'address.default_changed', details: {} },
    { action: 'address.archived', details: {} },
  ]);
});

void test('supplier delivery settings change comparison and checkout while orders preserve their delivery snapshot', async () => {
  const buyer = await login('buyer', 'dokki-market');
  const supplier = await login('supplier', 'nile-wholesale');
  const competitor = await login('supplier2', 'delta-wholesale');
  const path = '/supplier/delivery-settings';
  const get = (tokens: Tokens) => request(path, { tokens });
  const save = (tokens: Tokens, body: object) => request(path, { method: 'PUT', tokens, body });
  const original = routes.updateSupplierDeliverySettings.response.parse((await get(supplier)).data);
  const competitorSettings = (await get(competitor)).data;
  assert.equal((await request('/delivery-zones', { tokens: supplier })).status, 200);
  assert.equal((await save(buyer, original)).status, 403);
  const zone = { zoneCode: 'dokki', shippingMinor: 7000, freeShippingFromMinor: null, deliveryDays: 4 };
  const settings = { minimumSubtotalMinor: 50000, zones: [zone] };
  assert.equal((await save(supplier, { ...settings, zones: [zone, zone] })).status, 400);
  assert.equal((await save(supplier, { ...settings, zones: [{ ...zone, zoneCode: 'unknown-zone' }] })).status, 422);
  assert.deepEqual((await get(supplier)).data, original);

  const created = await request('/organizations/current/addresses', {
    method: 'POST',
    tokens: buyer,
    body: { zoneCode: 'dokki', label: 'Order shop', details: 'Original delivery details' },
  });
  assert.equal(created.status, 201);
  const addressId = routes.addAddress.response.parse(created.data).id;
  assert.equal((await line(buyer, ids.oilCarton, 2, true)).status, 200);
  const prior = await quote(buyer, addressId);
  assert.equal(prior.status, 201);
  assert.equal((await save(supplier, settings)).status, 200);
  assert.deepEqual((await get(competitor)).data, competitorSettings);
  assert.deepEqual((await get(supplier)).data, settings);
  assert.equal((await place(buyer, prior.data.id, 'sprint3-repriced')).data.code, 'QUOTE_CHANGED');

  const current = await quote(buyer, addressId);
  assert.equal(current.status, 201);
  const snapshot = routes.quote.response.parse(current.data).snapshot;
  const option = routes.compareOffers.response
    .parse((await compare(buyer, 24, addressId)).data)
    .options.find(({ offerId }) => offerId === ids.oilCarton);
  assert.equal(option?.deliveryDays, 4);
  assert.equal(option?.totals.shippingMinor, 7000);
  assert.deepEqual(option?.totals, snapshot.totals);

  const order = await place(buyer, current.data.id, 'sprint3-order');
  assert.equal(order.status, 201);
  assert.equal((await line(buyer, ids.oilCarton, 2)).status, 200);
  const addressPath = '/organizations/current/addresses/' + addressId;
  assert.equal((await request(addressPath, { method: 'DELETE', tokens: buyer })).status, 200);
  assert.equal((await quote(buyer, addressId)).data.code, 'ADDRESS_NOT_FOUND');
  assert.deepEqual(
    (await request('/orders/' + order.data.id, { tokens: buyer })).data.snapshot.address,
    snapshot.address,
  );

  assert.equal((await save(supplier, { ...settings, minimumSubtotalMinor: 999999 })).status, 200);
  assert.equal((await quote(buyer)).data.code, 'SUPPLIER_MINIMUM_NOT_MET');
  assert.ok(
    !routes.compareOffers.response
      .parse((await compare(buyer)).data)
      .options.some(({ offerId }) => offerId === ids.oilCarton),
  );
  assert.equal((await save(supplier, { ...settings, zones: [] })).status, 200);
  await seed(db);
  assert.deepEqual((await get(supplier)).data, { ...settings, zones: [] });
  assert.equal((await quote(buyer)).data.code, 'COVERAGE_UNAVAILABLE');
  const audit = await db.query<{ details: object }>(
    `SELECT details FROM audit_events WHERE organization_id = $1 AND action = 'supplier.delivery_settings_updated'
     ORDER BY id`,
    [ids.supplier],
  );
  assert.deepEqual(
    audit.rows.map(({ details }) => details),
    [settings, { ...settings, minimumSubtotalMinor: 999999 }, { ...settings, zones: [] }],
  );
});

void test('admin moderation validates equivalent barcodes and resolves compatible duplicates without moving listings', async () => {
  const admin = await login('admin', 'moradk-admin');
  const supplier = await login('supplier', 'nile-wholesale');
  const product = { name: 'Moderation water', brand: 'Moderation brand', category: 'Drinks', aliases: [] };
  const size = { baseUnit: 'L', baseSize: '1' };
  const barcode = '036000291452';
  const body = { ...product, variants: [{ ...size, name: 'One litre', gtin: barcode }] };
  const create = (payload: object) =>
    request('/admin/catalog/products', { method: 'POST', tokens: admin, body: payload });
  assert.equal((await create({ ...body, variants: [{ ...body.variants[0], gtin: '036000291453' }] })).status, 400);
  const created = await create(body);
  assert.equal(created.status, 201);
  const {
    id,
    variants: [source],
  } = routes.productCreate.response.parse(created.data);
  assert.equal(source.gtin, '00036000291452');
  const variantsPath = `/admin/catalog/products/${id}/variants`;
  const add = (payload: object, tokens = admin) => request(variantsPath, { method: 'POST', tokens, body: payload });
  const targetInput = { ...size, name: 'Litre bottle' };
  assert.equal((await add(targetInput, supplier)).status, 403);
  const conflict = await add({ ...targetInput, gtin: '00036000291452' });
  assert.equal(conflict.data.code, 'GTIN_ALREADY_EXISTS');
  assert.equal(conflict.data.details.variantId, source.id);
  assert.equal((await add({ ...size, name: 'ONE LITRE', baseSize: '1.000' })).data.code, 'VARIANT_ALREADY_EXISTS');
  const createdTarget = await add(targetInput);
  assert.equal(createdTarget.status, 201);
  const target = routes.variantCreate.response.parse(createdTarget.data);
  const edit = (variantId: string, payload: object) =>
    request(`/admin/catalog/variants/${variantId}`, { method: 'PUT', tokens: admin, body: payload });
  assert.equal((await edit(target.id, { ...targetInput, name: 'Bottle, one litre' })).status, 200);
  const merge = (from: string, into: string) =>
    request(`/admin/catalog/variants/${from}/merge`, {
      method: 'POST',
      tokens: admin,
      body: { targetVariantId: into, reason: 'Checked same pack' },
    });
  const differentPack = routes.variantCreate.response.parse((await add({ ...targetInput, baseSize: '0.5' })).data);
  assert.equal((await merge(source.id, differentPack.id)).data.code, 'VARIANT_MERGE_INCOMPATIBLE');
  assert.equal((await merge(source.id, target.id)).data.mergedIntoId, target.id);
  assert.equal((await merge(source.id, target.id)).status, 200);
  assert.equal((await edit(source.id, targetInput)).status, 404);
  assert.equal((await edit(target.id, { ...targetInput, baseSize: '2' })).data.code, 'VARIANT_PACK_IN_USE');
  const matches = await request('/supplier/catalog/variants?gtin=' + barcode, { tokens: supplier });
  assert.deepEqual(
    routes.supplierVariants.response.parse(matches.data).items.map(({ id }) => id),
    [target.id],
  );
  const adminVariants = routes.adminVariants.response.parse((await request(variantsPath, { tokens: admin })).data);
  assert.equal(adminVariants.items.find((variant) => variant.id === source.id)?.mergedIntoId, target.id);
  assert.equal((await edit(oilVariant, { ...size, name: 'Retitled', baseSize: '2' })).data.code, 'VARIANT_PACK_IN_USE');
  const oilAlias = routes.variantCreate.response.parse(
    (
      await request(`/admin/catalog/products/${ids.oil}/variants`, {
        method: 'POST',
        tokens: admin,
        body: { ...size, name: 'Other description' },
      })
    ).data,
  );
  assert.equal((await merge(oilVariant, oilAlias.id)).data.code, 'VARIANT_HAS_OFFERS');
  const audit = await db.query<{ details: { targetVariantId: string } }>(
    "SELECT details FROM audit_events WHERE action = 'catalog.variant_merged' AND subject_id = $1",
    [source.id],
  );
  assert.deepEqual(
    audit.rows.map(({ details }) => details.targetVariantId),
    [target.id],
  );
});

void test('bulk imports isolate row failures and supplier SKU ownership', async () => {
  const admin = await login('admin', 'moradk-admin');
  const supplier = await login('supplier', 'nile-wholesale');
  const other = await login('supplier2', 'delta-wholesale');
  const buyer = await login('buyer', 'dokki-market');
  const products = '/admin/catalog/products/import';
  const offers = '/supplier/offers/import';
  const submit = (path: string, tokens: Tokens, rows: unknown[]) =>
    request(path, { method: 'POST', tokens, body: { rows } });
  const product = {
    name: 'Import mango',
    brand: 'Import brand',
    category: 'Drinks',
    aliases: ['مانجو تجريبي'],
    variants: [{ name: 'One litre', baseUnit: 'L', baseSize: '1' }],
  };
  assert.equal((await submit(products, supplier, [product])).status, 403);
  assert.equal((await submit(products, admin, Array(21).fill({}))).status, 400);
  const invalid = {
    ...product,
    name: 'Rolled back mango',
    variants: [...product.variants, { name: 'Invalid', baseUnit: 'unknown', baseSize: '1' }],
  };
  const response = await submit(products, admin, [null, invalid, product, product]);
  assert.equal(response.status, 200);
  const [missing, rolledBack, imported, duplicate] = routes.productImport.response.parse(response.data).results;
  assert.equal(missing.status, 'rejected');
  assert.equal(rolledBack.status, 'rejected');
  assert.equal(rolledBack.code, 'CATALOG_UNIT_UNKNOWN');
  assert.equal(imported.status, 'imported');
  assert.deepEqual(duplicate, { row: 4, status: 'rejected', code: 'PRODUCT_ALREADY_EXISTS' });
  assert.equal(
    (await request('/catalog/products?search=Rolled%20back%20mango', { tokens: buyer })).data.items.length,
    0,
  );
  const variants = await request(`/admin/catalog/products/${imported.id}/variants`, { tokens: admin });
  const variantId = routes.adminVariants.response.parse(variants.data).items[0].id;
  const offer = {
    variantId,
    saleUnit: 'carton',
    unitsPerPack: 6,
    minimumPacks: 1,
    incrementPacks: 1,
    taxBasisPoints: 0,
    taxIncluded: true,
    available: true,
    supplierSku: ' mango-1 ',
    tiers: [{ fromPacks: 1, unitPriceMinor: 40000 }],
  };
  const setSku = (id: string, tokens: Tokens, supplierSku: string | null) =>
    request(`/supplier/offers/${id}/sku`, {
      method: 'PUT',
      tokens,
      body: { supplierSku },
    });
  assert.equal((await submit(offers, buyer, [offer])).status, 403);
  const importedOffers = routes.offerImport.response.parse(
    (
      await submit(offers, supplier, [
        { ...offer, organizationId: ids.otherSupplier },
        offer,
        { ...offer, unitsPerPack: 12, supplierSku: 'MANGO-1' },
        { ...offer, unitsPerPack: 12, supplierSku: 'MANGO-2' },
      ])
    ).data,
  ).results;
  assert.equal(importedOffers[0].status, 'rejected');
  assert.equal(importedOffers[0].code, 'VALIDATION_FAILED');
  assert.deepEqual(importedOffers[2], { row: 3, status: 'rejected', code: 'SUPPLIER_SKU_ALREADY_EXISTS' });
  assert.equal(importedOffers[1].status, 'imported');
  assert.equal(importedOffers[3].status, 'imported');
  const first = importedOffers[1].id;
  const second = importedOffers[3].id;
  assert.equal((await submit(offers, other, [offer])).data.results[0].status, 'imported');
  assert.equal((await setSku(first, other, 'OTHER')).status, 404);
  assert.equal((await setSku(first, supplier, 'mango-2')).data.code, 'SUPPLIER_SKU_ALREADY_EXISTS');
  assert.equal((await setSku(second, supplier, null)).data.supplierSku, null);
  const changed = routes.offerSku.response.parse((await setSku(first, supplier, 'mango-2')).data);
  assert.equal(changed.supplierSku, 'MANGO-2');
  assert.equal(changed.version, 1);
  const buyerOffers = await request(`/catalog/products/${imported.id}/offers`, { tokens: buyer });
  assert.equal(buyerOffers.status, 200);
  assert.ok(buyerOffers.data.items.length > 0);
  assert.ok(buyerOffers.data.items.every((item: object) => !('supplierSku' in item)));
  const change = await db.query('SELECT 1 FROM audit_events WHERE subject_id = $1 AND action = $2', [
    first,
    'offer.sku_updated',
  ]);
  assert.equal(change.rowCount, 1);
});

void test('email registration verifies ownership once and creates only a pending buyer', async (t) => {
  const original = process.env.EMAIL_REGISTRATION_ENABLED;
  t.after(() => {
    if (original === undefined) delete process.env.EMAIL_REGISTRATION_ENABLED;
    else process.env.EMAIL_REGISTRATION_ENABLED = original;
  });
  const email = 'new.email-buyer@example.test';
  const send = (value: string) => request('/auth/register/request', { method: 'POST', body: { email: value } });
  const confirm = (code: string, overrides: { slug?: string; email?: string } = {}) =>
    request('/auth/register/confirm', {
      method: 'POST',
      body: {
        email,
        code,
        name: 'Email Buyer',
        business: 'Email Shop',
        slug: 'email-shop',
        password: localPassword,
        ...overrides,
      },
    });

  process.env.EMAIL_REGISTRATION_ENABLED = 'false';
  assert.equal((await request('/auth/capabilities')).data.emailRegistration, false);
  assert.equal((await send(email)).data.code, 'REGISTRATION_UNAVAILABLE');
  process.env.EMAIL_REGISTRATION_ENABLED = 'true';
  assert.equal((await request('/auth/capabilities')).data.emailRegistration, true);

  const deliveries: Parameters<AccountMail['send']>[0][] = [];
  t.mock.method(app.get(AccountMail), 'send', async (job: Parameters<AccountMail['send']>[0]) => {
    deliveries.push(job);
  });
  const registration = app.get(BuyerRegistration);
  const registered = await send('buyer@moradk.test');
  const created = await send(email.toUpperCase());
  assert.deepEqual(registered, created);
  assert.equal(created.status, 200);
  assert.equal((await send(email)).status, 200);
  assert.equal((await db.query('SELECT 1 FROM users WHERE email = $1', [email])).rowCount, 0);
  assert.equal(await registration.deliverOnce(), true);
  assert.equal(await registration.deliverOnce(), false);
  assert.equal(deliveries.length, 1);
  assert.equal(deliveries[0].email, email);
  assert.equal(deliveries[0].purpose, 'register_buyer');
  const firstCode = deliveries[0].code;
  await db.query("UPDATE buyer_registration_codes SET expires_at = now() - interval '1 second' WHERE email = $1", [
    email,
  ]);
  assert.equal((await confirm(firstCode)).data.code, 'ACCOUNT_CODE_INVALID');
  assert.equal((await send(email)).status, 200);
  assert.equal(await registration.deliverOnce(), true);
  const { code } = deliveries[1];
  assert.notEqual(code, firstCode);
  assert.equal((await confirm(code, { email: 'other@example.test' })).data.code, 'ACCOUNT_CODE_INVALID');
  assert.equal((await confirm(code, { slug: 'dokki-market' })).data.code, 'BUSINESS_SLUG_UNAVAILABLE');

  const simultaneous = await Promise.all([confirm(code), confirm(code)]);
  const success = simultaneous.find((response) => response.status === 201);
  const invalid = simultaneous.find((response) => response.status === 401);
  assert.ok(success);
  assert.equal(invalid?.data.code, 'ACCOUNT_CODE_INVALID');
  const tokens = routes.confirmBuyerRegistration.response.parse(success.data);
  const me = await request('/me', { tokens });
  assert.equal(me.data.role, 'buyer_staff');
  assert.equal(me.data.approval, 'pending');
  assert.equal(me.data.organizationSlug, 'email-shop');
  assert.equal((await request('/cart', { tokens })).data.code, 'BUSINESS_APPROVAL_REQUIRED');
  const {
    rows: [user],
  } = await db.query<{ hash: string }>('SELECT password_hash AS hash FROM users WHERE email = $1', [email]);
  assert.match(user.hash, /^\$argon2id\$/);
  const login = await request('/auth/login', {
    method: 'POST',
    body: { email, password: localPassword, organization: 'email-shop' },
  });
  assert.equal(login.status, 200);
  assert.equal((await db.query('SELECT 1 FROM buyer_registration_codes WHERE email = $1', [email])).rowCount, 0);
});

void test('email recovery queues one retry-safe action and resets credentials once', async (t) => {
  const account = app.get(AccountActions);
  const buyer = await login('buyer2', 'giza-market');
  const admin = await login('admin', 'moradk-admin');
  const messages: Parameters<AccountMail['send']>[0][] = [];
  t.mock.method(app.get(AccountMail), 'send', async (message: Parameters<AccountMail['send']>[0]) => {
    messages.push(message);
    if (messages.length === 1) throw new Error('Temporary mail outage');
  });
  const recovery = (email: string) => request('/auth/password-recovery', { method: 'POST', body: { email } });
  const confirm = (code: string) =>
    request('/auth/password-recovery/confirm', {
      method: 'POST',
      body: { code, password: 'replacement-fixture-password' },
    });
  const original = await recovery('buyer2@moradk.test');
  assert.deepEqual(original, { status: 200, data: { success: true } });
  assert.deepEqual(await recovery('nonexistent@moradk.test'), original);
  assert.deepEqual(await recovery('admin@moradk.test'), original);
  assert.deepEqual(await recovery('BUYER2@moradk.test'), original);
  assert.equal((await request('/admin/account-email', { tokens: buyer })).status, 403);
  assert.deepEqual((await request('/admin/account-email', { tokens: admin })).data, {
    configured: true,
    pending: 1,
    failed: 0,
    accepted: 0,
  });
  assert.equal(await account.deliverOnce(), true);
  assert.equal(await account.deliverOnce(), false);
  await db.query("UPDATE account_actions SET available_at = now() - interval '1 second'");
  assert.equal(await account.deliverOnce(), true);
  assert.equal(await account.deliverOnce(), false);
  const [message, retry] = messages;
  assert.deepEqual(retry, message);
  assert.equal(message.email, 'buyer2@moradk.test');
  assert.equal(message.purpose, 'reset_password');
  const queue = await db.query(
    'SELECT code_hash, delivered_at IS NOT NULL AS accepted FROM account_actions WHERE id = $1',
    [message.id],
  );
  assert.deepEqual(queue.rows, [{ code_hash: sha256(message.code), accepted: true }]);
  assert.equal((await confirm('1'.repeat(43))).status, 422);
  assert.equal(
    (await request('/auth/account-deletion/confirm', { method: 'POST', body: { code: message.code } })).status,
    422,
  );
  const repeats = await Promise.all([confirm(message.code), confirm(message.code)]);
  assert.deepEqual(
    repeats.map(({ status }) => status).sort((first, second) => first - second),
    [200, 422],
  );
  assert.equal((await request('/me', { tokens: buyer })).status, 401);
  assert.equal(
    (await request('/auth/refresh', { method: 'POST', body: { refreshToken: buyer.refreshToken } })).status,
    401,
  );
  const signIn = (password: string) =>
    request('/auth/login', {
      method: 'POST',
      body: { email: 'buyer2@moradk.test', organization: 'giza-market', password },
    });
  assert.equal((await signIn(localPassword)).status, 401);
  assert.equal((await signIn('replacement-fixture-password')).status, 200);
  assert.match(
    (await db.query('SELECT password_hash FROM users WHERE email = $1', [message.email])).rows[0].password_hash,
    /^\$argon2id\$/,
  );
});

void test('buyer deletion erases access and credentials while preserving commercial history', async (t) => {
  const account = app.get(AccountActions);
  const buyer = await login('buyer', 'dokki-market');
  const other = await login('pending', 'pending-market');
  const me = routes.me.response.parse((await request('/me', { tokens: buyer })).data);
  const messages: Parameters<AccountMail['send']>[0][] = [];
  t.mock.method(app.get(AccountMail), 'send', async (message: Parameters<AccountMail['send']>[0]) => {
    messages.push(message);
  });
  const send = (path: string, body?: object, tokens?: Tokens) => request(path, { method: 'POST', tokens, body });
  assert.equal((await send('/account/deletion')).status, 401);
  assert.deepEqual(
    await send('/auth/account-deletion', { email: 'buyer@moradk.test' }),
    await send('/auth/account-deletion', { email: 'supplier@moradk.test' }),
  );
  assert.equal((await send('/account/deletion', undefined, buyer)).status, 200);
  assert.equal(await account.deliverOnce(), true);
  assert.equal(await account.deliverOnce(), false);
  const [{ code }] = messages;
  assert.equal((await send('/account/deletion/confirm', { code }, other)).data.code, 'ACCOUNT_CODE_INVALID');
  await db.query(
    "INSERT INTO google_identities (subject,user_id,email) VALUES ('deleted-fixture',$1,'buyer@moradk.test')",
    [me.userId],
  );
  const ordersBefore = await db.query('SELECT id, snapshot FROM orders WHERE buyer_id = $1 ORDER BY id', [
    me.organizationId,
  ]);
  assert.ok(ordersBefore.rowCount);
  assert.equal((await send('/account/deletion/confirm', { code }, buyer)).status, 200);
  assert.equal((await send('/auth/account-deletion/confirm', { code })).status, 422);
  assert.equal((await request('/me', { tokens: buyer })).status, 401);
  assert.equal((await send('/auth/refresh', { refreshToken: buyer.refreshToken })).status, 401);
  assert.equal((await db.query('SELECT 1 FROM google_identities WHERE user_id = $1', [me.userId])).rowCount, 0);
  assert.deepEqual(
    (
      await db.query(
        `SELECT email, name, password_hash, active, deleted_at IS NOT NULL AS deleted
    FROM users WHERE id = $1`,
        [me.userId],
      )
    ).rows,
    [{ email: null, name: 'Deleted account', password_hash: null, active: false, deleted: true }],
  );
  assert.deepEqual(
    (await db.query('SELECT id, snapshot FROM orders WHERE buyer_id = $1 ORDER BY id', [me.organizationId])).rows,
    ordersBefore.rows,
  );

  assert.equal((await send('/auth/account-deletion', { email: 'new-buyer@gmail.com' })).status, 200);
  assert.equal(await account.deliverOnce(), true);
  const providerOnly = messages.at(-1)!;
  await db.query("UPDATE account_actions SET expires_at = now() - interval '1 second' WHERE id = $1", [
    providerOnly.id,
  ]);
  assert.equal((await send('/auth/account-deletion/confirm', { code: providerOnly.code })).status, 422);
  await account.prune();
  assert.equal((await send('/auth/account-deletion', { email: 'new-buyer@gmail.com' })).status, 200);
  assert.equal(await account.deliverOnce(), true);
  assert.equal((await send('/auth/account-deletion/confirm', { code: messages.at(-1)!.code })).status, 200);
  assert.equal((await db.query('SELECT 1 FROM users WHERE email = $1', ['new-buyer@gmail.com'])).rowCount, 0);
});

void test('staging request tracing generates IDs and logs route templates without request values', async (t) => {
  const originalMode = process.env.APP_ENV;
  process.env.APP_ENV = 'staging';
  t.after(() => {
    if (originalMode === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = originalMode;
  });
  const log = t.mock.method(console, 'info', () => {});
  const response = await fetch(base + '/health?private=fixture-email@example.test', {
    headers: { 'X-Request-Id': 'injected' },
  });
  assert.equal(response.status, 200);
  await response.json();
  const requestId = response.headers.get('X-Request-Id');
  assert.match(requestId ?? '', /^[a-f0-9-]{36}$/);
  assert.notEqual((await fetch(base + '/health')).headers.get('X-Request-Id'), requestId);
  const records = log.mock.calls.flatMap(({ arguments: args }) => args.map((value) => String(value)));
  assert.ok(records.some((record) => record.includes(requestId ?? 'missing')));
  assert.ok(records.every((record) => !record.includes('private=') && !record.includes('injected')));
});

void test('migration checksum and history reject unexpected source changes', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'moradk-migrate-test-'));
  try {
    await assert.rejects(migrate(db, directory), /Missing applied migration/);
    for (const name of expectedMigrations) {
      await writeFile(join(directory, name), 'SELECT 1;');
    }
    await assert.rejects(migrate(db, directory), /Migration changed/);
  } finally {
    for (const name of expectedMigrations) {
      await rm(join(directory, name), { force: true });
    }
    // rmdir verifies that the temporary directory contains only our fixtures.
    const { rmdir } = await import('node:fs/promises');
    await rmdir(directory);
  }
});

void test('every published API operation has a successful response matching its contract', () => {
  const missing = operations.filter(({ name }) => !verifiedSuccesses.has(name)).map(({ name }) => name);
  assert.deepEqual(missing, []);
});
