import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { mobileKeys, readEnv } from '../packages/runtime-config/index.mjs';

export const mobileDirectory = fileURLToPath(new URL('../apps/mobile/', import.meta.url));
export const mobileRequire = createRequire(new URL('../apps/mobile/package.json', import.meta.url));

export function mobileEnv(release = false, inherited = process.env) {
  const { parseProjectEnv } = mobileRequire('@expo/env');
  const { env } = parseProjectEnv(mobileDirectory, {
    mode: release ? 'production' : 'development',
    silent: true,
    systemEnv: { ...inherited },
  });
  const result = { ...inherited, EXPO_NO_DOTENV: '1' };
  for (const key of Object.keys(result)) {
    if (key.startsWith('EXPO_PUBLIC_') && !mobileKeys.includes(key)) delete result[key];
  }
  for (const key of mobileKeys) {
    const value = (inherited[key] ?? env[key])?.trim();
    if (value) result[key] = value;
    else delete result[key];
  }
  if (!release)
    result.EXPO_PUBLIC_DEV_API_PORT = readEnv(new URL('../.env', import.meta.url), inherited).PORT?.trim() || '4000';
  for (const key of [
    'DATABASE_URL',
    'GOOGLE_CLIENT_ID',
    'ACCOUNT_ACTION_SECRET',
    'ACCOUNT_EMAIL_FROM',
    'RESEND_API_KEY',
    'DEEPGRAM_API_KEY',
    'GROQ_API_KEY',
    'DEEPGRAM_STT_USD_PER_HOUR',
    'GROQ_STT_USD_PER_HOUR',
    'MORADK_SMOKE_ADMIN_TOKEN',
  ]) {
    delete result[key];
  }
  return result;
}
