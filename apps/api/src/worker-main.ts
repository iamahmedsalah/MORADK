import 'reflect-metadata';
import { setTimeout as delay } from 'node:timers/promises';

import { AccountActions } from './account-actions.js';
import { AccountMail } from './account-mail.js';
import { BuyerRegistration } from './buyer-registration.js';
import { Db } from './db.js';
import { Outbox } from './outbox.js';
import { pruneRecommendationSnapshots } from './recommendations.js';
import { configure, log } from './runtime.js';
import { releaseExpiredStock } from './stock.js';

async function main() {
  if (!configure('worker')) {
    process.exitCode = 1;
    return;
  }
  const db = new Db();
  const worker = new Outbox(db);
  const mailer = new AccountMail();
  const accounts = new AccountActions(db, mailer);
  const registration = new BuyerRegistration(db, mailer);
  const stop = new AbortController();
  process.once('SIGINT', () => stop.abort());
  process.once('SIGTERM', () => stop.abort());
  db.pool.on('error', () => log('worker', 'error', 'database.connection_lost', {}));
  try {
    log('worker', 'info', 'outbox.worker_started', {});
    let nextCleanup = 0;
    while (!stop.signal.aborted) {
      try {
        const notifications = await worker.runOnce();
        const mail = await accounts.deliverOnce();
        const signupMail = await registration.deliverOnce();
        if (Date.now() >= nextCleanup) {
          nextCleanup = Date.now() + 60_000;
          await accounts.prune();
          await registration.prune();
          await pruneRecommendationSnapshots(db);
          await releaseExpiredStock(db);
        }
        if (notifications || mail || signupMail) continue;
      } catch {
        log('worker', 'error', 'outbox.poll_failed', {});
      }
      await delay(1000, undefined, { signal: stop.signal }).catch(() => {});
    }
  } finally {
    await db.onModuleDestroy();
  }
}

void main().catch(() => {
  log('worker', 'error', 'outbox.startup_failed', {});
  process.exitCode = 1;
});
