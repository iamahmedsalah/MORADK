import { spawn } from 'node:child_process';
import { watch } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ignoredDirectories = new Set([
  'node_modules',
  'dist',
  '.next',
  '.expo',
  '.turbo',
  'coverage',
  '.venv',
  '.uv-cache',
  '__pycache__',
]);
const ignoredFiles = new Set(['packages/contracts/openapi.json', 'packages/api-client/src/generated.ts']);
const workspaceConfig = new Set([
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'turbo.json',
  'tsconfig.base.json',
  '.oxlintrc.json',
  '.oxfmtrc.json',
]);

export function watchDevelopment(workspace, run) {
  let watcherTimer;
  let pending = true;
  let pendingRanking = false;
  let regenerate = true;
  let running = false;
  let closed = false;

  function schedule() {
    if (closed || running) return;
    clearTimeout(watcherTimer);
    watcherTimer = setTimeout(verify, 300);
  }

  async function verify() {
    running = true;
    const needsWorkspace = pending;
    const needsRanking = pendingRanking;
    pending = false;
    pendingRanking = false;
    const needsGeneration = regenerate;
    if (needsWorkspace) regenerate = false;
    try {
      if (needsRanking) await run('test:ranking');
      if (!needsWorkspace || closed) return;
      if (needsGeneration && !(await run('generate:api'))) {
        regenerate = true;
        return;
      }
      if (!closed) await run('check:built');
    } finally {
      running = false;
      if (pending || pendingRanking) schedule();
    }
  }

  function changed(path) {
    const parts = path.replaceAll('\\', '/').split('/');
    if (parts.some((part) => ignoredDirectories.has(part))) return;
    const name = parts.join('/');
    if (ignoredFiles.has(name)) return;
    if (/^apps\/ranking\/(?:.*\.py|pyproject\.toml|uv\.lock)$/u.test(name)) {
      pendingRanking = true;
      schedule();
      return;
    }
    const config = workspaceConfig.has(name);
    const source = /^(?:apps|packages|infra)\/.*\.(?:[cm]?[jt]sx?|json|ya?ml|sql)$/u.test(name);
    if (!config && !source) return;
    pending = true;
    regenerate ||= config || /^(?:apps\/api\/|packages\/runtime-config\/)/u.test(name);
    schedule();
  }

  const watchers = ['', 'apps', 'packages', 'infra'].map((directory) =>
    watch(join(workspace, directory), { recursive: Boolean(directory) }, (_event, file) => {
      if (file) changed(directory ? `${directory}/${file}` : file);
    }),
  );
  schedule();
  return () => {
    closed = true;
    clearTimeout(watcherTimer);
    for (const watcher of watchers) watcher.close();
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const workspace = fileURLToPath(new URL('../', import.meta.url));
  const pnpm = process.env.npm_execpath;
  if (!pnpm) throw new Error('Start the development watcher with pnpm check:watch.');
  const isScript = ['.js', '.cjs', '.mjs'].includes(extname(pnpm));
  let active;
  const stop = watchDevelopment(workspace, (task) => {
    console.info(`[MORADK] Running pnpm ${task}`);
    return new Promise((done) => {
      const args = ['run', task];
      active = spawn(isScript ? process.execPath : pnpm, isScript ? [pnpm, ...args] : args, {
        cwd: workspace,
        stdio: ['ignore', 'inherit', 'inherit'],
      });
      const finish = (success) => {
        active = undefined;
        if (!success) console.error(`[MORADK] ${task} failed. The watcher will retry after the next edit.`);
        done(success);
      };
      active.once('error', () => finish(false));
      active.once('exit', (code) => finish(code === 0));
    });
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      stop();
      active?.kill(signal);
    });
  }
  console.info('[MORADK] Watching source files for Swagger regeneration and tests.');
}
