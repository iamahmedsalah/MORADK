import { readEnv, reportConfig, validateConfig } from '@moradk/runtime-config';
import type { NextConfig } from 'next';

let upstream: string;
try {
  const env = readEnv('../../.env');
  if (!reportConfig('portal', validateConfig('portal', env))) throw new Error('INVALID_CONFIG');
  upstream = (env.API_INTERNAL_URL?.trim() || 'http://127.0.0.1:4000').replace(/\/+$/, '');
} catch {
  throw new Error('Portal configuration validation failed');
}
const config: NextConfig = {
  transpilePackages: ['@moradk/api-client'],
  poweredByHeader: false,
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${upstream}/api/v1/:path*` }];
  },
};
export default config;
