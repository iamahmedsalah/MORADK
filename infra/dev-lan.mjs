import { spawn } from 'node:child_process';
import { extname } from 'node:path';

const pnpm = process.env.npm_execpath;
if (!pnpm) {
  console.error('Run this command with pnpm dev:lan.');
  process.exitCode = 1;
} else {
  const script = ['.js', '.cjs', '.mjs'].includes(extname(pnpm));
  const command = script ? process.execPath : pnpm;
  const args = script ? [pnpm, 'run', 'dev'] : ['run', 'dev'];
  const child = spawn(command, args, {
    env: { ...process.env, HOST: '0.0.0.0' },
    stdio: 'inherit',
  });
  child.once('error', () => {
    console.error(JSON.stringify({ service: 'dev', message: 'lan.start_failed' }));
    process.exitCode = 1;
  });
  child.once('exit', (code, signal) => {
    process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 1);
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal));
}
