import { readEnv, validateConfig } from '../packages/runtime-config/index.mjs';
import { apiPort, lanAddresses, probeApi } from './api-reachability.mjs';

const env = readEnv(new URL('../.env', import.meta.url));
const port = apiPort(env);

if (!port) {
  console.error(JSON.stringify({ service: 'dev', message: 'probe.invalid_api_port' }));
  process.exitCode = 1;
} else {
  const lan = process.argv.slice(2).includes('--lan');
  const addresses = lanAddresses();
  const loopback = await probeApi('127.0.0.1', port);
  console.info(JSON.stringify({ service: 'api', target: 'loopback', ...loopback }));
  const results = await Promise.all(addresses.map((host) => probeApi(host, port)));
  const reachable = results.filter(({ result }) => result === 'READY').length;
  console.info(
    JSON.stringify({
      service: 'api',
      target: 'host-lan',
      result: addresses.length === 0 ? 'NO_PRIVATE_IPV4' : reachable ? 'READY' : 'UNREACHABLE',
      reachableInterfaces: reachable,
      checkedInterfaces: addresses.length,
    }),
  );
  const problems = validateConfig('api', env);
  if (problems.length) console.error(JSON.stringify({ service: 'api', issues: problems }));
  if (problems.length || loopback.result !== 'READY' || (lan && !reachable)) process.exitCode = 1;
}
