import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';

import { reportConfig, validateConfig } from '../packages/runtime-config/index.mjs';
import { mobileDirectory, mobileEnv, mobileRequire } from './mobile-env.mjs';

try {
  const args = process.argv.slice(2);
  const variant = args.find((flag) => flag.startsWith('--variant='));
  const configuration = args.indexOf('--configuration');
  const androidVariant = args.indexOf('--variant');
  const release =
    args[0] === 'export' ||
    (configuration >= 0 && args[configuration + 1]?.toLowerCase() === 'release') ||
    args.some((flag) => /^--configuration=release$/i.test(flag)) ||
    (androidVariant >= 0 && /release$/i.test(args[androidVariant + 1] ?? '')) ||
    Boolean(variant && /release$/i.test(variant));
  const env = mobileEnv(release);
  if (!release && !env.EXPO_PUBLIC_API_URL) {
    const port = env.EXPO_PUBLIC_DEV_API_PORT;
    if (args.includes('--android')) env.EXPO_PUBLIC_API_URL = `http://10.0.2.2:${port}/api/v1`;
    if (args.includes('--ios')) env.EXPO_PUBLIC_API_URL = `http://127.0.0.1:${port}/api/v1`;
  }
  if (!reportConfig('mobile', validateConfig('mobile', env, release))) process.exitCode = 1;
  else {
    if (args[0] === 'start') {
      console.info(
        JSON.stringify({
          service: 'mobile',
          message: 'preview.api_target',
          target: env.EXPO_PUBLIC_API_URL ? 'configured' : 'metro-host',
        }),
      );
    }
    const cli = join(dirname(mobileRequire.resolve('expo/package.json')), 'bin', 'cli');
    const child = spawn(process.execPath, [cli, ...args], { cwd: mobileDirectory, env, stdio: 'inherit' });
    child.on('error', () => {
      console.error(JSON.stringify({ service: 'mobile', message: 'expo.start_failed' }));
      process.exitCode = 1;
    });
    child.on('exit', (code, signal) => {
      process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 1);
    });
    for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal));
  }
} catch {
  console.error(JSON.stringify({ service: 'mobile', message: 'config.read_failed' }));
  process.exitCode = 1;
}
