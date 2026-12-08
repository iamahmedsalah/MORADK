import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { AccountMail, accountCode, accountMailConfig, type MailJob } from './account-mail.js';
import { createBuyerOrganization } from './buyer-organization.js';
import { Db, sha256 } from './db.js';
import { fail } from './errors.js';
import { limitAuth, startBuyerSession } from './identity.js';
import { argonWritesEnabled, hashPassword } from './password.js';

export function emailRegistrationConfig() {
  if (process.env.EMAIL_REGISTRATION_ENABLED === 'true' && argonWritesEnabled()) return accountMailConfig();
}

type Registration = { email: string; code: string; name: string; business: string; slug: string; password: string };
const purpose = 'register_buyer';

@Injectable()
export class BuyerRegistration {
  constructor(
    private readonly db: Db,
    private readonly mail: AccountMail,
  ) {}

  async request(email: string, ip: string) {
    const config = emailRegistrationConfig();
    if (!config) fail(503, 'REGISTRATION_UNAVAILABLE');
    email = email.toLowerCase();
    await limitAuth(this.db, [
      { key: `register-request:${sha256(email)}`, limit: 4 },
      { key: `register-request-ip:${sha256(ip)}`, limit: 24 },
    ]);
    const id = randomUUID();
    await this.db.query(
      `INSERT INTO buyer_registration_codes AS current (id, email, code_hash, expires_at, resend_at)
       SELECT $1, $2, $3, now() + interval '15 minutes', now() + interval '60 seconds'
       WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = $2)
       ON CONFLICT (email) DO UPDATE SET id = EXCLUDED.id, code_hash = EXCLUDED.code_hash,
         expires_at = EXCLUDED.expires_at, resend_at = EXCLUDED.resend_at, available_at = now(),
         attempts = 0, delivered_at = NULL
       WHERE current.expires_at <= now() OR (current.resend_at <= now() AND current.available_at <= now())`,
      [id, email, sha256(accountCode(id, purpose, config.secret))],
    );
    return { success: true as const };
  }

  async confirm(input: Registration, ip: string) {
    if (!emailRegistrationConfig()) fail(503, 'REGISTRATION_UNAVAILABLE');
    const email = input.email.toLowerCase();
    await limitAuth(this.db, [
      { key: `register-confirm:${sha256(email)}`, limit: 8 },
      { key: `register-confirm-ip:${sha256(ip)}`, limit: 40 },
    ]);
    const match = 'email = $1 AND code_hash = $2 AND expires_at > clock_timestamp()';
    const lookup = [email, sha256(input.code)];
    const candidate = await this.db.query(`SELECT 1 FROM buyer_registration_codes WHERE ${match}`, lookup);
    if (!candidate.rowCount) fail(401, 'ACCOUNT_CODE_INVALID');

    const passwordHash = await hashPassword(input.password);
    return this.db.tx(async (connection) => {
      const consumed = await connection.query(`DELETE FROM buyer_registration_codes WHERE ${match}`, lookup);
      if (!consumed.rowCount) fail(401, 'ACCOUNT_CODE_INVALID');
      const {
        rows: [user],
      } = await connection.query<{ id: string }>(
        `INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3)
         ON CONFLICT (email) DO NOTHING RETURNING id`,
        [email, input.name, passwordHash],
      );
      if (!user) fail(409, 'REGISTRATION_EMAIL_IN_USE');
      const organizationId = await createBuyerOrganization(connection, user.id, input.slug, input.business);
      return startBuyerSession(connection, user.id, organizationId);
    });
  }

  async deliverOnce() {
    const config = emailRegistrationConfig();
    if (!config) return false;
    const {
      rows: [job],
    } = await this.db.query<MailJob>(
      `WITH next AS (
         SELECT r.id FROM buyer_registration_codes r
         WHERE r.delivered_at IS NULL AND r.attempts < 3 AND r.expires_at > clock_timestamp()
           AND r.available_at <= now() AND NOT EXISTS (SELECT 1 FROM users u WHERE u.email = r.email)
         ORDER BY r.available_at, r.id LIMIT 1 FOR UPDATE SKIP LOCKED
       )
       UPDATE buyer_registration_codes r SET attempts = r.attempts + 1, available_at = now() + interval '60 seconds'
       FROM next WHERE r.id = next.id
       RETURNING r.id, 'register_buyer' AS purpose, r.email, r.code_hash AS "codeHash"`,
    );
    if (!job) return false;
    if (await this.mail.deliver(job, config))
      await this.db.query('UPDATE buyer_registration_codes SET delivered_at = now() WHERE id = $1', [job.id]);
    return true;
  }

  async prune() {
    await this.db.query('DELETE FROM buyer_registration_codes WHERE expires_at <= clock_timestamp()');
  }
}
