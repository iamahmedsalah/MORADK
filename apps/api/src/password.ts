import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

import { argon2id, hash, verify } from 'argon2';

import { fail } from './errors.js';

const policy = { type: argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1, hashLength: 32 } as const;
const legacyFormat = /^[a-f0-9]{32}:[a-f0-9]{128}$/;
const argonFormat = /^\$argon2id\$v=19\$m=(\d{1,6}),t=(\d{1,2}),p=(\d{1,2})\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/;
const dummy = '$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const deriveLegacy = promisify(scrypt);
const waiters: Array<() => void> = [];
let active = 0;

async function bounded<T>(work: () => Promise<T>): Promise<T> {
  if (active >= 2) {
    if (waiters.length >= 16) fail(503, 'AUTH_BUSY');
    await new Promise<void>((resolve) => waiters.push(resolve));
  } else {
    active += 1;
  }
  try {
    return await work();
  } finally {
    const next = waiters.shift();
    if (next) next();
    else active -= 1;
  }
}

export function argonWritesEnabled() {
  return process.env.ARGON2ID_PASSWORD_WRITES !== 'false';
}

export async function hashPassword(password: string) {
  return bounded(async () => {
    if (argonWritesEnabled()) return hash(password, policy);
    const salt = randomBytes(16).toString('hex');
    const key = (await deriveLegacy(password, salt, 64)) as Buffer;
    return `${salt}:${key.toString('hex')}`;
  });
}

export async function checkPassword(password: string, stored: string | null | undefined) {
  return bounded(async () => {
    if (stored && legacyFormat.test(stored)) {
      const [salt, digest] = stored.split(':');
      const key = (await deriveLegacy(password, salt, 64)) as Buffer;
      return { valid: timingSafeEqual(key, Buffer.from(digest, 'hex')), legacy: true };
    }

    const parameters = stored?.match(argonFormat);
    if (stored && parameters) {
      const [memory, passes, lanes] = parameters.slice(1).map(Number);
      if (lanes >= 1 && lanes <= 4 && memory >= 8 * lanes && memory <= 131072 && passes >= 1 && passes <= 6) {
        return { valid: await verify(stored, password), legacy: false };
      }
    }
    await verify(dummy, password);
    return { valid: false, legacy: false };
  });
}
