import { join } from 'node:path';

import { readEnv, reportConfig, validateConfig, type ConfigTarget } from '@moradk/runtime-config';

import type { recommendationAssociationReport } from './recommendation-associations.js';
import type { DatasetReadiness } from './recommendation-readiness.js';
import type { TopsisOutcome } from './topsis-shadow.js';

const environmentFile = join(__dirname, '../../../../.env');
const keys = [
  'DATABASE_URL',
  'APP_ENV',
  'HOST',
  'PORT',
  'TRUST_LOCAL_PROXY',
  'ARGON2ID_PASSWORD_WRITES',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_REGISTRATION_ENABLED',
  'EMAIL_REGISTRATION_ENABLED',
  'ACCOUNT_ACTION_SECRET',
  'ACCOUNT_EMAIL_FROM',
  'RESEND_API_KEY',
  'DEEPGRAM_API_KEY',
  'GROQ_API_KEY',
  'DEEPGRAM_STT_USD_PER_HOUR',
  'GROQ_STT_USD_PER_HOUR',
  'RECOMMENDATION_RANKING_POLICY',
  'RECOMMENDATION_TOPSIS_PORT',
  'RECOMMENDATION_ALLOCATION_PORT',
];

export function configure(target: Extract<ConfigTarget, 'api' | 'worker' | 'manage'>) {
  try {
    const env = readEnv(environmentFile);
    if (!reportConfig(target, validateConfig(target, env))) return false;
    for (const key of keys) {
      const value = env[key];
      if (value !== undefined) process.env[key] = value.trim();
    }
    if (!process.env.APP_ENV) process.env.APP_ENV = 'preview';
    return true;
  } catch {
    console.error(JSON.stringify({ service: target, message: 'config.read_failed' }));
    return false;
  }
}

type Empty = Record<string, never>;
type Events = {
  'api.started': { swaggerUrl?: string };
  'api.startup_failed': Empty;
  'api.request': { requestId: string; method: string; route?: string; status: number; durationMs: number };
  'api.unexpected_error': { requestId?: string; databaseCode?: string };
  'database.connection_lost': Empty;
  'database.operation_completed': { operation: 'migrate' | 'seed' };
  'database.operation_failed': {
    code:
      | 'INVALID_OPERATION'
      | 'INVALID_SPLIT_DATE'
      | 'SEED_REQUIRES_LOCAL_DATABASE'
      | 'CATALOG_FIXTURE_DATABASE_REQUIRED'
      | 'DATABASE_FAILURE';
  };
  'catalog.fixtures_seeded': { products: number; variants: number; offers: number };
  'recommendations.dataset_profiled': DatasetReadiness;
  'recommendations.associations_evaluated': Awaited<ReturnType<typeof recommendationAssociationReport>>;
  'recommendations.allocation_shadow': {
    algorithmVersion: string;
    outcome: string;
    fallbackUsed: boolean;
    durationMs: number;
  };
  'recommendations.topsis_shadow': {
    algorithmVersion: string;
    candidateCount: number;
    outcome: TopsisOutcome;
  };
  'outbox.worker_started': Empty;
  'outbox.poll_failed': Empty;
  'outbox.startup_failed': Empty;
  'outbox.delivery_failed': { eventId: string };
  'account_mail.delivery_failed': { actionId: string };
};

export function log<Event extends keyof Events>(
  service: 'api' | 'worker' | 'manage',
  level: 'info' | 'warn' | 'error',
  message: Event,
  fields: Events[Event],
) {
  console[level](JSON.stringify({ ...fields, timestamp: new Date().toISOString(), service, level, message }));
}
