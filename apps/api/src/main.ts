import { createApp, swaggerEnabled, swaggerPath } from './app.js';
import { apiPrefix } from './openapi.js';
import { configure, log } from './runtime.js';

async function main() {
  if (!configure('api')) {
    process.exitCode = 1;
    return;
  }
  const app = await createApp();
  app.enableShutdownHooks();
  try {
    await app.listen(Number(process.env.PORT?.trim() || 4000), process.env.HOST?.trim() || '127.0.0.1');
    const swaggerUrl = swaggerEnabled() ? `${await app.getUrl()}${apiPrefix}/${swaggerPath}` : undefined;
    log('api', 'info', 'api.started', { swaggerUrl });
  } catch {
    await app.close();
    throw new Error('API startup failed');
  }
}

void main().catch(() => {
  log('api', 'error', 'api.startup_failed', {});
  process.exitCode = 1;
});
