import { isIP } from 'node:net';
import { pathToFileURL } from 'node:url';

const publicReads = [
  ['health', '/api/v1/health', (body) => body?.success === true],
  [
    'authCapabilities',
    '/api/v1/auth/capabilities',
    (body) =>
      ['googleSignIn', 'googleRegistration', 'emailRegistration'].every((key) => typeof body?.[key] === 'boolean'),
  ],
];

export async function runPilotLoad(origin, { requests = 20, concurrency = 5, buyerToken } = {}) {
  const target = URL.parse(origin);
  const host = target?.hostname;
  const local = host === 'localhost' || host === '[::1]' || (isIP(host ?? '') === 4 && host.startsWith('127.'));
  if (
    !target ||
    !host ||
    target.username ||
    target.password ||
    target.search ||
    target.hash ||
    target.pathname !== '/' ||
    (target.protocol !== 'https:' && !(local && target.protocol === 'http:'))
  ) {
    throw new Error('Use a loopback HTTP origin or an HTTPS origin without a path or credentials.');
  }
  if (
    !Number.isInteger(requests) ||
    requests < 1 ||
    requests > 200 ||
    !Number.isInteger(concurrency) ||
    concurrency < 1 ||
    concurrency > Math.min(requests, 10)
  ) {
    throw new Error('Use 1–200 requests per operation and 1–10 concurrent requests, up to the request count.');
  }

  const reads = [...publicReads];
  if (buyerToken) {
    reads.push(['catalogSearch', '/api/v1/catalog/search?limit=10', (body) => Array.isArray(body?.items), buyerToken]);
  }
  const operations = [];
  for (const [operation, path, validate, token] of reads) {
    const elapsed = [];
    const failures = {};
    let next = 0;
    async function sample() {
      while (next++ < requests) {
        const start = performance.now();
        let outcome = 'network_or_timeout';
        try {
          const response = await fetch(new URL(path, target), {
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
            redirect: 'manual',
            signal: AbortSignal.timeout(5000),
          });
          if (response.status !== 200) {
            outcome = `http_${response.status}`;
            await response.body?.cancel();
          } else {
            const requestId = response.headers.get('x-request-id') ?? '';
            const body = await response.json().catch(() => null);
            if (validate(body) && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(requestId)) {
              elapsed.push(performance.now() - start);
              continue;
            }
            outcome = 'invalid_response';
          }
        } catch {
          // Keep failure details and connection values out of the report.
        }
        failures[outcome] = (failures[outcome] ?? 0) + 1;
      }
    }
    await Promise.all(Array.from({ length: concurrency }, sample));
    elapsed.sort((first, second) => first - second);
    const percentile = (fraction) =>
      elapsed.length ? Math.round(elapsed[Math.ceil(fraction * elapsed.length) - 1]) : null;
    operations.push({
      operation,
      successful: elapsed.length,
      failures,
      p50Ms: percentile(0.5),
      p95Ms: percentile(0.95),
    });
  }
  return { requestsPerOperation: requests, concurrency, operations };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [origin, requests = '20', concurrency = '5', ...extra] = process.argv.slice(2);
  try {
    if (!origin || extra.length) throw new Error('Usage: pnpm pilot:load <origin> [requests] [concurrency]');
    const report = await runPilotLoad(origin, {
      requests: Number(requests),
      concurrency: Number(concurrency),
      buyerToken: process.env.MORADK_LOAD_BUYER_TOKEN,
    });
    console.log(JSON.stringify(report, null, 2));
    if (report.operations.some(({ successful }) => successful !== report.requestsPerOperation)) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
