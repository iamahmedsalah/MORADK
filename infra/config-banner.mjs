import { isIP } from 'node:net';

const mail = ['ACCOUNT_ACTION_SECRET', 'ACCOUNT_EMAIL_FROM', 'RESEND_API_KEY'];
const targets = {
  api: [
    'APP_ENV',
    'DATABASE_URL',
    'HOST',
    'PORT',
    'TRUST_LOCAL_PROXY',
    'ARGON2ID_PASSWORD_WRITES',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_REGISTRATION_ENABLED',
    'EMAIL_REGISTRATION_ENABLED',
    'DEEPGRAM_API_KEY',
    'GROQ_API_KEY',
    'DEEPGRAM_STT_USD_PER_HOUR',
    'GROQ_STT_USD_PER_HOUR',
    'RECOMMENDATION_RANKING_POLICY',
    'RECOMMENDATION_TOPSIS_PORT',
    'RECOMMENDATION_ALLOCATION_PORT',
    ...mail,
  ],
  worker: ['APP_ENV', 'DATABASE_URL', 'ARGON2ID_PASSWORD_WRITES', 'EMAIL_REGISTRATION_ENABLED', ...mail],
  portal: ['API_INTERNAL_URL'],
  mobile: [
    'EXPO_PUBLIC_API_URL',
    'EXPO_PUBLIC_GOOGLE_CLIENT_ID',
    'EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID',
    'EXPO_PUBLIC_DEMO_ACCOUNTS',
    'EXPO_PUBLIC_UI_PREVIEW',
  ],
};

const defaulted = new Set(['APP_ENV', 'HOST', 'PORT', 'TRUST_LOCAL_PROXY', 'API_INTERNAL_URL', 'EXPO_PUBLIC_API_URL']);
const switches = new Set([
  'ARGON2ID_PASSWORD_WRITES',
  'GOOGLE_REGISTRATION_ENABLED',
  'EMAIL_REGISTRATION_ENABLED',
  'EXPO_PUBLIC_DEMO_ACCOUNTS',
  'EXPO_PUBLIC_UI_PREVIEW',
]);

export function reportBanner(target, env, issues, release) {
  const problems = new Map(issues.map(({ key, code }) => [key, code]));
  const lines = [
    `[${target.toUpperCase()}${release ? ' RELEASE' : ''}] ${issues.length ? 'ACTION REQUIRED' : 'VALID'}`,
  ];
  for (const key of targets[target]) {
    const value = env[key]?.trim();
    let status = problems.get(key);
    if (!status) {
      if (switches.has(key)) {
        const enabled = value === 'true' || (!value && key === 'ARGON2ID_PASSWORD_WRITES');
        status = enabled ? 'ENABLED' : 'DISABLED';
      } else if (key === 'DATABASE_URL' && value) {
        const host = URL.parse(value).hostname.toLowerCase();
        const loopback = host === 'localhost' || host === '[::1]' || (isIP(host) === 4 && host.startsWith('127.'));
        status = loopback ? 'CONFIGURED (LOOPBACK HOST)' : 'CONFIGURED (NETWORK HOST)';
      } else {
        status = value ? 'CONFIGURED' : defaulted.has(key) ? 'DEFAULT' : 'NOT SET (OPTIONAL)';
      }
    }
    lines.push(`  ${key.padEnd(35)} ${status}`);
  }
  if (target === 'api') {
    lines.push('  Signup needs all three mail settings. Google signup also needs GOOGLE_CLIENT_ID.');
  }
  console.info(lines.join('\n'));
  return !issues.length;
}
