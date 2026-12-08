import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { mobileEnv } from './mobile-env.mjs';

const cli = fileURLToPath(new URL('./dev-check.mjs', import.meta.url));
const fake = 'moradk-private-test-value';
const withDatabase = {
  ...process.env,
  DATABASE_URL: `postgresql://fixture:${fake}@127.0.0.1:55439/local`,
  APP_ENV: 'local',
  PORT: '4000',
  HOST: '127.0.0.1',
  TRUST_LOCAL_PROXY: '',
  ARGON2ID_PASSWORD_WRITES: '',
  GOOGLE_CLIENT_ID: '',
  GOOGLE_REGISTRATION_ENABLED: 'false',
  EMAIL_REGISTRATION_ENABLED: 'false',
  ACCOUNT_ACTION_SECRET: '',
  ACCOUNT_EMAIL_FROM: '',
  RESEND_API_KEY: '',
  DEEPGRAM_API_KEY: '',
  GROQ_API_KEY: '',
  DEEPGRAM_STT_USD_PER_HOUR: '',
  GROQ_STT_USD_PER_HOUR: '',
  RECOMMENDATION_RANKING_POLICY: '',
  RECOMMENDATION_TOPSIS_PORT: '',
};

function runCli(args, env) {
  const result = spawnSync(process.execPath, [cli, ...args], { env, encoding: 'utf8', timeout: 10000 });
  assert.ifError(result.error);
  const output = result.stdout + result.stderr;
  assert.ok(!output.includes(fake), 'Private configuration appeared in output');
  assert.doesNotMatch(output, /env: (load|export)/);
  return { status: result.status, output };
}

function run(args, env) {
  const { status, output } = runCli(args, env);
  return { status, line: JSON.parse(output.trim()) };
}

test('configuration success only reports service and outcome', () => {
  const result = run(['api'], withDatabase);
  assert.deepEqual(result, { status: 0, line: { message: 'config.valid', service: 'api' } });
});

test('voice provider keys stay on the API server and rates require valid USD amounts', () => {
  const enabled = { ...withDatabase, DEEPGRAM_API_KEY: fake, GROQ_API_KEY: fake, GROQ_STT_USD_PER_HOUR: '-1' };
  assert.deepEqual(run(['api'], enabled).line.issues, [{ key: 'GROQ_STT_USD_PER_HOUR', code: 'INVALID_VALUE' }]);
  const active = runCli(['--banner', 'api'], { ...enabled, GROQ_STT_USD_PER_HOUR: '0.111' });
  assert.equal(active.status, 0);
  assert.match(active.output, /DEEPGRAM_API_KEY\s+CONFIGURED/);
  assert.match(active.output, /GROQ_API_KEY\s+CONFIGURED/);
  assert.equal(mobileEnv(false, enabled).DEEPGRAM_API_KEY, undefined);
  assert.equal(mobileEnv(true, enabled).GROQ_API_KEY, undefined);
});

test('the configuration banner identifies the database host type without exposing the target', () => {
  const local = runCli(['--banner', 'api'], withDatabase);
  assert.equal(local.status, 0);
  assert.match(local.output, /DATABASE_URL\s+CONFIGURED \(LOOPBACK HOST\)/);
  const remote = runCli(['--banner', 'api'], {
    ...withDatabase,
    DATABASE_URL: `postgresql://fixture:${fake}@db.example.test/moradk_dev?sslmode=verify-full`,
  });
  assert.equal(remote.status, 0);
  assert.match(remote.output, /DATABASE_URL\s+CONFIGURED \(NETWORK HOST\)/);
  assert.doesNotMatch(remote.output, /db\.example\.test|moradk_dev|sslmode|postgresql:/);
});

test('recommendation weighting requires a complete versioned policy and hides the configured values', () => {
  const value = JSON.stringify({ version: 'ranking-config-fixture', costWeightBps: 2500, deliveryWeightBps: 7500 });
  const valid = runCli(['--banner', 'api'], { ...withDatabase, RECOMMENDATION_RANKING_POLICY: value });
  assert.equal(valid.status, 0);
  assert.match(valid.output, /RECOMMENDATION_RANKING_POLICY\s+CONFIGURED/);
  assert.doesNotMatch(valid.output, /ranking-config-fixture|2500|7500/);
  const invalid = run(['api'], {
    ...withDatabase,
    RECOMMENDATION_RANKING_POLICY: JSON.stringify({ version: 'invalid', costWeightBps: 2500, deliveryWeightBps: 7000 }),
  });
  assert.equal(invalid.status, 1);
  assert.deepEqual(invalid.line.issues, [{ key: 'RECOMMENDATION_RANKING_POLICY', code: 'INVALID_VALUE' }]);
});

test('TOPSIS shadow validates local port and requires a weighted baseline', () => {
  const env = { ...withDatabase, RECOMMENDATION_TOPSIS_PORT: '4101' };
  assert.deepEqual(run(['api'], env).line.issues, [{ key: 'RECOMMENDATION_RANKING_POLICY', code: 'MISSING' }]);
  env.RECOMMENDATION_RANKING_POLICY = JSON.stringify({
    version: 'ranking-config-fixture',
    costWeightBps: 5000,
    deliveryWeightBps: 5000,
  });
  const valid = runCli(['--banner', 'api'], env);
  assert.equal(valid.status, 0);
  assert.match(valid.output, /RECOMMENDATION_TOPSIS_PORT\s+CONFIGURED/);
  assert.doesNotMatch(valid.output, /4101|ranking-config-fixture/);
  assert.deepEqual(run(['api'], { ...env, RECOMMENDATION_TOPSIS_PORT: '65536' }).line.issues, [
    { key: 'RECOMMENDATION_TOPSIS_PORT', code: 'INVALID_VALUE' },
  ]);
});

test('the configuration banner keeps all values private', () => {
  const env = {
    ...withDatabase,
    GOOGLE_CLIENT_ID: 'moradk-banner-demo.apps.googleusercontent.com',
    ACCOUNT_ACTION_SECRET: 'cd'.repeat(32),
    ACCOUNT_EMAIL_FROM: 'MORADK <private-banner@example.test>',
    RESEND_API_KEY: 're_private_banner_token',
  };
  const { status, output } = runCli(['--banner', 'api'], env);
  assert.equal(status, 0);
  assert.match(output, /MORADK configuration \| values hidden/);
  assert.match(output, /\[API\] VALID/);
  assert.match(output, /ARGON2ID_PASSWORD_WRITES\s+ENABLED/);
  assert.match(output, /GOOGLE_REGISTRATION_ENABLED\s+DISABLED/);
  assert.match(output, /EMAIL_REGISTRATION_ENABLED\s+DISABLED/);
  assert.match(output, /RESEND_API_KEY\s+CONFIGURED/);
  for (const key of [
    'DATABASE_URL',
    'GOOGLE_CLIENT_ID',
    'ACCOUNT_ACTION_SECRET',
    'ACCOUNT_EMAIL_FROM',
    'RESEND_API_KEY',
  ])
    assert.ok(!output.includes(env[key]));
  assert.deepEqual(run(['--banner', 'api', '--json'], env), {
    status: 0,
    line: { message: 'config.valid', service: 'api' },
  });
});

test('the configuration banner identifies missing and invalid settings by name', () => {
  const { status, output } = runCli(['--banner', 'api'], {
    ...withDatabase,
    GOOGLE_CLIENT_ID: '',
    ACCOUNT_ACTION_SECRET: fake,
    GOOGLE_REGISTRATION_ENABLED: 'true',
  });
  assert.equal(status, 1);
  assert.match(output, /\[API\] ACTION REQUIRED/);
  assert.match(output, /GOOGLE_CLIENT_ID\s+MISSING/);
  assert.match(output, /ACCOUNT_ACTION_SECRET\s+INVALID_VALUE/);
  assert.match(output, /ACCOUNT_EMAIL_FROM\s+MISSING/);
  assert.match(output, /RESEND_API_KEY\s+MISSING/);
});

test('invalid and missing settings report only setting names and issue codes', () => {
  const result = run(['api'], {
    ...withDatabase,
    DATABASE_URL: fake,
    PORT: fake,
    GOOGLE_REGISTRATION_ENABLED: 'true',
    RESEND_API_KEY: fake,
  });
  assert.equal(result.status, 1);
  assert.equal(result.line.message, 'config.invalid');
  assert.deepEqual(result.line.issues, [
    { key: 'DATABASE_URL', code: 'INVALID_URL' },
    { key: 'PORT', code: 'INVALID_VALUE' },
    { key: 'GOOGLE_CLIENT_ID', code: 'MISSING' },
    { key: 'ACCOUNT_ACTION_SECRET', code: 'MISSING' },
    { key: 'ACCOUNT_EMAIL_FROM', code: 'MISSING' },
  ]);
});

test('mobile release rejects a local HTTP URL without showing it', () => {
  const env = {
    ...process.env,
    EXPO_PUBLIC_API_URL: `http://127.0.0.1:4000/${fake}`,
    EXPO_PUBLIC_GOOGLE_CLIENT_ID: '',
    EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: '',
  };
  assert.equal(run(['mobile'], env).status, 0);
  const result = run(['mobile', '--release'], env);
  assert.equal(result.status, 1);
  assert.deepEqual(result.line.issues, [{ key: 'EXPO_PUBLIC_API_URL', code: 'INVALID_URL' }]);
});

test('mobile demo accounts must be explicitly enabled with a boolean flag', () => {
  const env = {
    ...process.env,
    EXPO_PUBLIC_API_URL: 'http://127.0.0.1:4000/api/v1',
    EXPO_PUBLIC_GOOGLE_CLIENT_ID: '',
    EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: '',
  };
  assert.equal(run(['mobile'], { ...env, EXPO_PUBLIC_DEMO_ACCOUNTS: 'true' }).status, 0);
  const result = run(['mobile'], { ...env, EXPO_PUBLIC_DEMO_ACCOUNTS: fake });
  assert.equal(result.status, 1);
  assert.deepEqual(result.line.issues, [{ key: 'EXPO_PUBLIC_DEMO_ACCOUNTS', code: 'INVALID_VALUE' }]);
});

test('mobile screen previews require an explicit boolean flag', () => {
  const env = {
    ...process.env,
    EXPO_PUBLIC_API_URL: 'http://127.0.0.1:4000/api/v1',
    EXPO_PUBLIC_GOOGLE_CLIENT_ID: '',
    EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: '',
    EXPO_PUBLIC_DEMO_ACCOUNTS: 'false',
  };
  assert.equal(run(['mobile'], { ...env, EXPO_PUBLIC_UI_PREVIEW: 'true' }).status, 0);
  const result = run(['mobile'], { ...env, EXPO_PUBLIC_UI_PREVIEW: fake });
  assert.equal(result.status, 1);
  assert.deepEqual(result.line.issues, [{ key: 'EXPO_PUBLIC_UI_PREVIEW', code: 'INVALID_VALUE' }]);
});

test('email signup requires mail configuration and Argon2id on both server processes', () => {
  const env = { ...withDatabase, EMAIL_REGISTRATION_ENABLED: 'true', ARGON2ID_PASSWORD_WRITES: 'false' };
  for (const target of ['api', 'worker']) {
    const result = run([target], env);
    assert.equal(result.status, 1);
    assert.deepEqual(result.line.issues, [
      { key: 'ARGON2ID_PASSWORD_WRITES', code: 'INVALID_VALUE' },
      { key: 'ACCOUNT_ACTION_SECRET', code: 'MISSING' },
      { key: 'ACCOUNT_EMAIL_FROM', code: 'MISSING' },
      { key: 'RESEND_API_KEY', code: 'MISSING' },
    ]);
  }
});

test('the development probe uses the configured port and omits response bodies', async () => {
  const server = createServer((request, response) => {
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify(
        request.url === '/api/v1/auth/capabilities'
          ? { googleSignIn: false, googleRegistration: false, emailRegistration: false, extra: fake }
          : { success: true, extra: fake },
      ),
    );
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  try {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [fileURLToPath(new URL('./dev-probe.mjs', import.meta.url))],
      { env: { ...withDatabase, PORT: String(server.address().port) }, timeout: 12000 },
    );
    assert.match(stdout, /"target":"loopback","result":"READY"/);
    assert.match(stdout, /"target":"host-lan"/);
    assert.ok(!stdout.includes(fake));
  } finally {
    server.close();
  }
});

test('the Metro API port is forwarded only in development', () => {
  const env = { PORT: '4401', DATABASE_URL: fake, EXPO_PUBLIC_DEV_API_PORT: '4402' };
  const dev = mobileEnv(false, env);
  assert.equal(dev.EXPO_PUBLIC_DEV_API_PORT, '4401');
  assert.equal(dev.DATABASE_URL, undefined);
  assert.equal(mobileEnv(true, env).EXPO_PUBLIC_DEV_API_PORT, undefined);
});

test('phone development rejects a remote database without exposing its connection string', () => {
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('./dev-phone.mjs', import.meta.url))], {
    env: { ...withDatabase, DATABASE_URL: `postgresql://owner:${fake}@remote.example.test/moradk` },
    encoding: 'utf8',
    timeout: 10000,
  });
  assert.ifError(child.error);
  assert.equal(child.status, 1);
  assert.match(child.stderr, /use a local PostgreSQL database/);
  assert.doesNotMatch(child.stdout + child.stderr, /moradk-private-test-value|remote\.example\.test/);
});
