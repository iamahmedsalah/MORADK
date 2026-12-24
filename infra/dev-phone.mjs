import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { readEnv, validateConfig } from '../packages/runtime-config/index.mjs';
import { apiPort, lanAddresses, probeApi } from './api-reachability.mjs';
import { ensureLocalDatabase, listening } from './local-db.mjs';
import { mobileEnv } from './mobile-env.mjs';

const workspace = fileURLToPath(new URL('../', import.meta.url));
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

function needsApiBuild() {
  const mainJs = resolve(workspace, 'apps/api/dist/src/main.js');
  const workerJs = resolve(workspace, 'apps/api/dist/src/worker-main.js');
  if (!existsSync(mainJs) || !existsSync(workerJs)) return true;
  const builtMtime = Math.min(statSync(mainJs).mtimeMs, statSync(workerJs).mtimeMs);
  const srcDir = resolve(workspace, 'apps/api/src');
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.ts') && statSync(resolve(srcDir, entry.name)).mtimeMs > builtMtime) {
      return true;
    }
  }
  return false;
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
  if (!(await ensureLocalDatabase(db, () => stopping))) {
    if (!stopping)
      console.error('[MORADK] Start the local PostgreSQL instance configured in .env and run pnpm dev:phone again.');
    return 1;
  }
  if (stopping) return 130;
  if (needsApiBuild()) {
    const pnpm = process.env.npm_execpath;
    const isScript = Boolean(pnpm && ['.js', '.cjs', '.mjs'].includes(extname(pnpm)));
    const buildArgs = isScript ? [pnpm, 'run', 'build:api'] : ['run', 'build:api'];
    const buildResult = spawnSync(isScript ? process.execPath : pnpm || (windows ? 'pnpm.cmd' : 'pnpm'), buildArgs, {
      cwd: workspace,
      stdio: 'inherit',
    });
    if (buildResult.status !== 0) {
      if (!stopping) console.error('[MORADK] API build failed. Run pnpm build:api to see details.');
      return buildResult.status ?? 1;
    }
  }
  if (stopping) return 130;
  const developmentEnv = {
    ...process.env,
    EXPO_PUBLIC_DEMO_ACCOUNTS: mobileEnv().EXPO_PUBLIC_DEMO_ACCOUNTS ?? 'true',
  };
  const api = launch(['--watch', '--watch-path=dist/src', 'dist/src/main.js'], {
    cwd: resolve(workspace, 'apps/api'),
    env: { ...developmentEnv, HOST: '0.0.0.0' },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  const worker = launch(['--watch', '--watch-path=../api/dist/src', '../api/dist/src/worker-main.js'], {
    cwd: resolve(workspace, 'apps/worker'),
    env: developmentEnv,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  const backend = Promise.race([api, worker]);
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
