import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { basename, resolve, sep } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { readEnv } from '../packages/runtime-config/index.mjs';

const workspace = fileURLToPath(new URL('../', import.meta.url));
const managed = resolve(workspace, '.expo/moradk-local-db');
const windows = process.platform === 'win32';

export function listening(host, port) {
  return new Promise((done) => {
    const socket = connect({ host, port, timeout: 750 });
    const finish = (open) => {
      socket.destroy();
      done(open);
    };
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

export async function ensureLocalDatabase(db, isStopping = () => false) {
  const port = Number(db.port || 5432);
  const { Client } = createRequire(resolve(workspace, 'apps/api/package.json'))('pg');

  async function ready() {
    const client = new Client({ connectionString: db.href, connectionTimeoutMillis: 5000, query_timeout: 5000 });
    try {
      await client.connect();
      await client.query('SELECT 1');
      return 'ready';
    } catch (error) {
      if (error.code === '57P03') return 'recovering';
      return !error.code || error.code === 'ECONNREFUSED' || error.code === 'ECONNRESET' ? 'starting' : 'failed';
    } finally {
      await client.end().catch(() => {});
    }
  }

  async function waitForDatabase() {
    const startedAt = Date.now();
    let deadline = startedAt + 30000;
    let recovering = false;
    let lastLog = 0;
    while (!isStopping() && Date.now() < deadline) {
      const status = await ready();
      if (status === 'ready') return true;
      if (status === 'failed') return false;
      if (status === 'recovering' && !recovering) {
        recovering = true;
        deadline = startedAt + 240000;
      }
      const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
      if (elapsedSec >= 3 && elapsedSec - lastLog >= 5) {
        lastLog = elapsedSec;
        console.info(`[MORADK] Waiting for local PostgreSQL (${status}, ${elapsedSec}s)...`);
      }
      await wait(1000);
    }
    return false;
  }

  if (await listening(db.hostname, port)) return waitForDatabase();

  const launcher = resolve(managed, 'launcher.json');
  const data = resolve(managed, 'data');
  if (!windows || !existsSync(launcher) || !existsSync(resolve(data, 'PG_VERSION'))) return false;
  const config = JSON.parse(readFileSync(launcher, 'utf8'));
  const postgres = resolve(workspace, config.executable);
  const tools = resolve(workspace, '.expo') + sep;
  if (
    db.hostname !== '127.0.0.1' ||
    db.pathname !== '/moradk' ||
    port !== config.port ||
    !postgres.startsWith(tools) ||
    basename(postgres) !== 'postgres.exe' ||
    !existsSync(postgres)
  )
    return false;

  console.info('[MORADK] Starting workspace PostgreSQL.');
  const launched = spawnSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `$ErrorActionPreference = 'Stop'
    $data = '"' + $env:MORADK_PG_DATA + '"'
    Start-Process -FilePath $env:MORADK_PG_EXE -ArgumentList '-F','-D',$data,'-h','127.0.0.1','-p',$env:MORADK_PG_PORT -WindowStyle Hidden -RedirectStandardError $env:MORADK_PG_LOG -RedirectStandardOutput $env:MORADK_PG_OUTPUT`,
    ],
    {
      env: {
        ...process.env,
        MORADK_PG_DATA: data,
        MORADK_PG_EXE: postgres,
        MORADK_PG_PORT: String(port),
        MORADK_PG_LOG: resolve(managed, 'postgres.log'),
        MORADK_PG_OUTPUT: resolve(managed, 'stdout.log'),
      },
      windowsHide: true,
      stdio: 'ignore',
      timeout: 10000,
    },
  );
  if (launched.status !== 0) return false;
  return waitForDatabase();
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const env = readEnv(resolve(workspace, '.env'));
  const db = URL.parse(env.DATABASE_URL ?? '');
  if (env.APP_ENV?.trim() === 'local' && db && ['127.0.0.1', 'localhost'].includes(db.hostname)) {
    const ok = await ensureLocalDatabase(db);
    if (!ok) {
      console.error('[MORADK] Local PostgreSQL is not reachable. Check DATABASE_URL in .env.');
      process.exitCode = 1;
    }
  }
}
