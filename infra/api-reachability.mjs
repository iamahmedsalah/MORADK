import { networkInterfaces } from 'node:os';

export function apiPort(env) {
  const raw = env.PORT?.trim() || '4000';
  return /^\d{1,5}$/.test(raw) && Number(raw) > 0 && Number(raw) <= 65535 ? Number(raw) : undefined;
}

export function lanAddresses() {
  return Object.values(networkInterfaces()).flatMap((entries = []) =>
    entries
      .filter(
        ({ address, family, internal }) =>
          family === 'IPv4' && !internal && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address),
      )
      .map(({ address }) => address),
  );
}

export async function probeApi(host, port) {
  try {
    const base = `http://${host}:${port}/api/v1`;
    const health = await fetch(base + '/health', { signal: AbortSignal.timeout(1500), redirect: 'error' });
    if (!health.ok) return { result: 'HEALTH_FAILED', status: health.status };
    const auth = await fetch(base + '/auth/capabilities', { signal: AbortSignal.timeout(1500), redirect: 'error' });
    if (!auth.ok) return { result: 'AUTH_OPTIONS_FAILED', status: auth.status };
    const capabilities = await auth.json();
    if (
      typeof capabilities?.googleSignIn !== 'boolean' ||
      typeof capabilities.googleRegistration !== 'boolean' ||
      typeof capabilities.emailRegistration !== 'boolean'
    )
      return { result: 'UNEXPECTED_RESPONSE' };
    return { result: 'READY' };
  } catch {
    return { result: 'UNREACHABLE' };
  }
}
