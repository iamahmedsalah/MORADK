import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { basename, resolve, sep } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { readEnv, validateConfig } from '../packages/runtime-config/index.mjs';
import { apiPort, lanAddresses, probeApi } from './api-reachability.mjs';
import { mobileEnv } from './mobile-env.mjs';

const workspace = fileURLToPath(new URL('../', import.meta.url));
const managed = resolve(workspace, '.expo/moradk-local-db');
const windows = process.platform === 'win32';
const children = [];
let stopping = false;

function stop() {
  stopping = true;
  for (const child of children.toReversed()) {
    if (!child.pid || child.exitCode !== null || child.signalCode) continue;
    if (windows) {
      const result = spawnSync('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], {
        stdio: 'ignore',
        timeout: 5000,
      });
      if (result.status !== 0) child.kill();
    } else {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        // The process group may already have stopped.
      }
    }
  }
}

function launch(args, options) {
  const child = spawn(process.execPath, args, { cwd: workspace, detached: !windows, ...options });
  children.push(child);
  const done = new Promise((resolve) => {
    child.once('error', () => resolve(1));
    child.once('exit', (code, signal) => resolve(code ?? (signal === 'SIGINT' ? 130 : 1)));
  });
  return done;
}

function listening(host, port) {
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

async function ensureLocalDatabase(db) {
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
    Start-Process -FilePath $env:MORADK_PG_EXE -ArgumentList '-D',$data,'-h','127.0.0.1','-p',$env:MORADK_PG_PORT -WindowStyle Hidden -RedirectStandardError $env:MORADK_PG_LOG -RedirectStandardOutput $env:MORADK_PG_OUTPUT`,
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

  async function waitForDatabase() {
    const startedAt = Date.now();
    let deadline = startedAt + 30000;
    let recovering = false;
    while (!stopping && Date.now() < deadline) {
      const status = await ready();
      if (status === 'ready' || status === 'failed') return status === 'ready';
      if (status === 'recovering' && !recovering) {
        recovering = true;
        deadline = startedAt + 240000;
        console.info('[MORADK] Waiting for local PostgreSQL to finish startup.');
      }
      await wait(1000);
    }
    return false;
  }
}

async function main() {
  const env = readEnv(resolve(workspace, '.env'));
  const port = apiPort(env);
  const db = URL.parse(env.DATABASE_URL ?? '');
  if (env.APP_ENV?.trim() !== 'local' || !db || !['127.0.0.1', 'localhost'].includes(db.hostname)) {
    console.error('[MORADK] Set APP_ENV=local and use a local PostgreSQL database in .env.');
    return 1;
  }
  if (!port || validateConfig('api', env).length || validateConfig('worker', env).length) {
    console.error('[MORADK] Configuration needs attention. Run pnpm dev:check.');
    return 1;
  }
  const addresses = lanAddresses();
  if (!addresses.length) {
    console.error('[MORADK] Connect the computer and phone to the same private Wi-Fi.');
    return 1;
  }
  if (await listening('127.0.0.1', port)) {
    console.error(
      '[MORADK] The API port is in use. Stop the previous development server and run pnpm dev:phone again.',
    );
    return 1;
  }
  if (!(await ensureLocalDatabase(db))) {
    if (!stopping)
      console.error('[MORADK] Start the local PostgreSQL instance configured in .env and run pnpm dev:phone again.');
    return 1;
  }
  if (stopping) return 130;
  const developmentEnv = {
    ...process.env,
    EXPO_PUBLIC_DEMO_ACCOUNTS: mobileEnv().EXPO_PUBLIC_DEMO_ACCOUNTS ?? 'true',
  };
  const backend = launch(['infra/dev-lan.mjs'], {
    env: {
      ...developmentEnv,
      TURBO_UI: 'false',
      API_INTERNAL_URL: env.API_INTERNAL_URL?.trim() || `http://127.0.0.1:${port}`,
    },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  const deadline = Date.now() + 90000;
  while (!stopping && Date.now() < deadline) {
    const status = await Promise.race([Promise.all(addresses.map((host) => probeApi(host, port))), backend]);
    if (stopping) return 130;
    if (typeof status === 'number') return status || 1;
    if (status.some(({ result }) => result === 'READY')) {
      console.info('[MORADK] API ready on the LAN. Opening Expo Go preview.');
      const metro = launch(['infra/mobile-dev.mjs', 'start', '--go', '--lan', ...process.argv.slice(2)], {
        env: developmentEnv,
        stdio: 'inherit',
      });
      return Promise.race([backend, metro]);
    }
    await wait(500);
  }
  if (!stopping)
    console.error(
      '[MORADK] The API did not become ready on the LAN. Check the backend output or run pnpm dev:probe --lan.',
    );
  return stopping ? 130 : 1;
}

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);
try {
  process.exitCode = await main();
} catch {
  console.error('[MORADK] Phone development startup failed. Check the workspace and run pnpm dev:check.');
  process.exitCode = 1;
} finally {
  stop();
}
