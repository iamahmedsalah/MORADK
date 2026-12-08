import 'reflect-metadata';
import { seedCatalogFixtures } from './catalog-fixtures.js';
import { Db, migrate } from './db.js';
import { recommendationAssociationReport } from './recommendation-associations.js';
import { recommendationReadiness } from './recommendation-readiness.js';
import { configure, log } from './runtime.js';
import { seed } from './seed.js';

async function main() {
  if (!configure('manage')) {
    process.exitCode = 1;
    return;
  }
  const [operation, splitDay, ...extra] = process.argv.slice(2);
  const reporting = operation === 'recommendations:readiness' || operation === 'recommendations:associations';
  if (operation !== 'migrate' && operation !== 'seed' && operation !== 'catalog:fixtures' && !reporting) {
    log('manage', 'error', 'database.operation_failed', { code: 'INVALID_OPERATION' });
    process.exitCode = 1;
    return;
  }
  const splitAt = splitDay && /^\d{4}-\d{2}-\d{2}$/.test(splitDay) ? new Date(`${splitDay}T00:00:00.000Z`) : undefined;
  if (
    reporting &&
    (!splitAt || !Number.isFinite(+splitAt) || splitAt.toISOString().slice(0, 10) !== splitDay || extra.length)
  ) {
    log('manage', 'error', 'database.operation_failed', { code: 'INVALID_SPLIT_DATE' });
    process.exitCode = 1;
    return;
  }
  if (
    operation === 'seed' &&
    (process.env.APP_ENV !== 'local' ||
      !['127.0.0.1', 'localhost', 'postgres'].includes(new URL(process.env.DATABASE_URL!).hostname))
  ) {
    log('manage', 'error', 'database.operation_failed', { code: 'SEED_REQUIRES_LOCAL_DATABASE' });
    process.exitCode = 1;
    return;
  }
  const db = new Db();
  try {
    if (operation === 'recommendations:readiness') {
      log('manage', 'info', 'recommendations.dataset_profiled', await recommendationReadiness(db, splitAt!));
    } else if (operation === 'recommendations:associations') {
      log(
        'manage',
        'info',
        'recommendations.associations_evaluated',
        await recommendationAssociationReport(db, splitAt!),
      );
    } else if (operation === 'catalog:fixtures') {
      const url = new URL(process.env.DATABASE_URL!);
      if (
        process.env.APP_ENV !== 'local' ||
        !['127.0.0.1', 'localhost'].includes(url.hostname) ||
        url.pathname !== '/moradk_catalog_demo' ||
        splitDay
      ) {
        log('manage', 'error', 'database.operation_failed', { code: 'CATALOG_FIXTURE_DATABASE_REQUIRED' });
        process.exitCode = 1;
        return;
      }
      log('manage', 'info', 'catalog.fixtures_seeded', await seedCatalogFixtures(db));
    } else {
      if (operation === 'migrate') await migrate(db);
      if (operation === 'seed') await seed(db);
      log('manage', 'info', 'database.operation_completed', { operation });
    }
  } finally {
    await db.onModuleDestroy();
  }
}

void main().catch(() => {
  log('manage', 'error', 'database.operation_failed', { code: 'DATABASE_FAILURE' });
  process.exitCode = 1;
});
