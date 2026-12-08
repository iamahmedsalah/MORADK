import { readEnv, reportConfig, validateConfig } from '../packages/runtime-config/index.mjs';
import { reportBanner } from './config-banner.mjs';
import { mobileEnv } from './mobile-env.mjs';

const targets = ['api', 'worker', 'portal', 'mobile'];
const rootFile = new URL('../.env', import.meta.url);

function portalEnv() {
  const files = ['.env.development.local', '.env.local', '.env.development', '.env'];
  const app = files.reduce((env, file) => readEnv(new URL('../apps/portal/' + file, import.meta.url), env), {});
  return { ...readEnv(rootFile, {}), ...app, ...process.env };
}

const args = process.argv.slice(2);
const banner = args.includes('--banner') && !args.includes('--json');
const [requested, mode, ...extra] = args.filter((arg) => arg !== '--banner' && arg !== '--json');
if (
  extra.length ||
  (requested && !targets.includes(requested)) ||
  (mode && (requested !== 'mobile' || mode !== '--release'))
) {
  console.error(JSON.stringify({ message: 'config.invalid_target' }));
  process.exitCode = 1;
} else {
  if (banner) console.info('\n=== MORADK configuration | values hidden ===');
  const release = mode === '--release';
  for (const target of requested ? [requested] : targets) {
    try {
      const env = target === 'mobile' ? mobileEnv(release) : target === 'portal' ? portalEnv() : readEnv(rootFile);
      const issues = validateConfig(target, env, release);
      if (!(banner ? reportBanner(target, env, issues, release) : reportConfig(target, issues))) process.exitCode = 1;
    } catch {
      console.error(
        banner
          ? `[${target.toUpperCase()}] CONFIGURATION READ FAILED`
          : JSON.stringify({ service: target, message: 'config.read_failed' }),
      );
      process.exitCode = 1;
    }
  }
}
