import { existsSync, readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { parseEnv } from 'node:util';

export const mobileKeys = [
  'EXPO_PUBLIC_API_URL',
  'EXPO_PUBLIC_GOOGLE_CLIENT_ID',
  'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID',
  'EXPO_PUBLIC_DEMO_ACCOUNTS',
  'EXPO_PUBLIC_UI_PREVIEW',
];

export function readEnv(file, inherited = process.env) {
  const fromFile = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
  return { ...fromFile, ...inherited };
}

function url(value, protocols) {
  const result = URL.parse(value);
  return result && protocols.includes(result.protocol) && result.hostname ? result : undefined;
}

const clientId = /^[a-z0-9-]+\.apps\.googleusercontent\.com$/i;
const hexSecret = /^[a-f0-9]{64}$/i;
const validPort = (value) => /^\d+$/.test(value) && Number(value) > 0 && Number(value) <= 65535;

export function parseRecommendationRankingPolicy(value) {
  if (!value) return undefined;
  try {
    const policy = JSON.parse(value);
    if (!policy || typeof policy !== 'object' || Array.isArray(policy) || Object.keys(policy).length !== 3)
      return undefined;
    const { version, costWeightBps, deliveryWeightBps } = policy;
    if (
      typeof version === 'string' &&
      /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,39}$/.test(version) &&
      Number.isInteger(costWeightBps) &&
      Number.isInteger(deliveryWeightBps) &&
      costWeightBps > 0 &&
      deliveryWeightBps > 0 &&
      costWeightBps + deliveryWeightBps === 10000
    )
      return { version, costWeightBps, deliveryWeightBps };
  } catch {
    return undefined;
  }
}

export function validateConfig(target, env, release = false) {
  const issues = [];
  const get = (key) => env[key]?.trim() || undefined;
  const check = (key, predicate, required = false, code = 'INVALID_VALUE') => {
    const value = get(key);
    if (!value && required) issues.push({ key, code: 'MISSING' });
    else if (value && !predicate(value)) issues.push({ key, code });
    return value;
  };
  const validHttpUrl = (value, protocols) => {
    const parsed = url(value, protocols);
    return parsed && !parsed.username && !parsed.password && !parsed.search && !parsed.hash;
  };
  if (target === 'portal') {
    check('API_INTERNAL_URL', (value) => validHttpUrl(value, ['http:', 'https:']), false, 'INVALID_URL');
    return issues;
  }
  if (target === 'mobile') {
    check(
      'EXPO_PUBLIC_API_URL',
      (value) => validHttpUrl(value, release ? ['https:'] : ['http:', 'https:']),
      release,
      'INVALID_URL',
    );
    const webId = check('EXPO_PUBLIC_GOOGLE_CLIENT_ID', (value) => clientId.test(value));
    if (check('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID', (value) => clientId.test(value)) && !webId)
      issues.push({ key: 'EXPO_PUBLIC_GOOGLE_CLIENT_ID', code: 'MISSING' });
    check('EXPO_PUBLIC_DEMO_ACCOUNTS', (value) => value === 'true' || value === 'false');
    check('EXPO_PUBLIC_UI_PREVIEW', (value) => value === 'true' || value === 'false');
    return issues;
  }
  check(
    'DATABASE_URL',
    (value) => {
      const parsed = url(value, ['postgresql:', 'postgres:']);
      return parsed && parsed.pathname.length > 1;
    },
    true,
    'INVALID_URL',
  );
  check('APP_ENV', (value) => ['local', 'preview', 'staging', 'production'].includes(value));
  if (target === 'manage') return issues;

  if (target === 'api') {
    check('PORT', validPort);
    check('RECOMMENDATION_ALLOCATION_PORT', validPort);
    const topsisPort = check('RECOMMENDATION_TOPSIS_PORT', validPort);
    check('RECOMMENDATION_RANKING_POLICY', parseRecommendationRankingPolicy, Boolean(topsisPort));
    for (const key of ['DEEPGRAM_API_KEY', 'GROQ_API_KEY']) check(key, (value) => /^[\x21-\x7e]{1,512}$/.test(value));
    for (const key of ['DEEPGRAM_STT_USD_PER_HOUR', 'GROQ_STT_USD_PER_HOUR'])
      check(key, (value) => /^\d{1,4}(?:\.\d{1,6})?$/.test(value));
    check('HOST', (value) => isIP(value) || /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i.test(value));
    check('TRUST_LOCAL_PROXY', (value) => ['0', '1'].includes(value));
    check('GOOGLE_REGISTRATION_ENABLED', (value) => ['true', 'false'].includes(value));
  }
  const googleRegistration = target === 'api' && get('GOOGLE_REGISTRATION_ENABLED') === 'true';
  const emailRegistration =
    check('EMAIL_REGISTRATION_ENABLED', (value) => ['true', 'false'].includes(value)) === 'true';
  check('ARGON2ID_PASSWORD_WRITES', (value) => value === 'true' || (!emailRegistration && value === 'false'));
  const registration = googleRegistration || emailRegistration;
  if (target === 'api') check('GOOGLE_CLIENT_ID', (value) => clientId.test(value), googleRegistration);
  const anyMail = ['ACCOUNT_ACTION_SECRET', 'ACCOUNT_EMAIL_FROM', 'RESEND_API_KEY'].some(get);
  check('ACCOUNT_ACTION_SECRET', (value) => hexSecret.test(value), registration || anyMail);
  check(
    'ACCOUNT_EMAIL_FROM',
    (value) =>
      /^[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+$/.test(value) || /^[^\r\n<>]+<[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+>$/.test(value),
    registration || anyMail,
  );
  check('RESEND_API_KEY', () => true, registration || anyMail);
  return issues;
}

export function reportConfig(target, issues) {
  const record = { message: issues.length ? 'config.invalid' : 'config.valid', service: target };
  if (issues.length) {
    console.error(JSON.stringify({ ...record, issues }));
    return false;
  }
  console.info(JSON.stringify(record));
  return true;
}
