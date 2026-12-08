import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { AccountMail, accountCode, accountMailConfig, type AccountPurpose, type MailJob } from './account-mail.js';
import { Db, sha256 } from './db.js';
import { fail } from './errors.js';
import { limitAuth } from './identity.js';
import { hashPassword } from './password.js';

type Recipient = { email: string } | { userId: string };
type AccountChange = { purpose: 'reset_password'; passwordHash: string } | { purpose: 'delete_account' };
const success = { success: true } as const;
const allowed = `u.active AND u.email IS NOT NULL AND EXISTS (SELECT 1 FROM memberships WHERE user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM memberships WHERE user_id = u.id
    AND (role = 'platform_admin' OR ($1::account_action = 'delete_account' AND role <> 'buyer_staff')))`;

@Injectable()
export class AccountActions {
  constructor(
    private readonly db: Db,
    private readonly email: AccountMail,
  ) {}

  async request(purpose: AccountPurpose, recipient: Recipient, ip: string) {
    const config = accountMailConfig();
    if (!config) fail(503, 'ACCOUNT_EMAIL_UNAVAILABLE');
    const email = 'email' in recipient ? recipient.email.toLowerCase() : null;
    const userId = 'userId' in recipient ? recipient.userId : null;
    await limitAuth(this.db, [
      { key: `account-action:${sha256(email ?? userId ?? '')}`, limit: 4 },
      { key: `account-action-ip:${sha256(ip)}`, limit: 24 },
    ]);
    const id = randomUUID();
    const hash = sha256(accountCode(id, purpose, config.secret));
    await this.db.query(
      `INSERT INTO account_actions AS a (purpose, user_id, id, code_hash, expires_at)
        SELECT $1::account_action, u.id, $4, $5, clock_timestamp() + interval '15 minutes' FROM users u
        WHERE (u.email = $2 OR u.id = $3) AND ${allowed} FOR SHARE OF u
        ON CONFLICT (user_id, purpose) DO UPDATE SET id = EXCLUDED.id, code_hash = EXCLUDED.code_hash,
          expires_at = EXCLUDED.expires_at, available_at = now(), attempts = 0, delivered_at = NULL
        WHERE a.expires_at <= clock_timestamp()`,
      [purpose, email, userId, id, hash],
    );
    return success;
  }

  async reset(code: string, password: string, ip: string) {
    const action = await this.confirmable('reset_password', code, ip);
    const passwordHash = await hashPassword(password);
    return this.finish(action, { purpose: 'reset_password', passwordHash });
  }

  async remove(code: string, ip: string, expectedUser?: string) {
    const action = await this.confirmable('delete_account', code, ip, expectedUser);
    return this.finish(action, { purpose: 'delete_account' });
  }

  private async confirmable(purpose: AccountPurpose, code: string, ip: string, expectedUser?: string) {
    await limitAuth(this.db, [{ key: `account-confirm-ip:${sha256(ip)}`, limit: 30 }]);
    const {
      rows: [action],
    } = await this.db.query<{ id: string; userId: string }>(
      `SELECT id, user_id AS "userId" FROM account_actions WHERE purpose = $1 AND code_hash = $2
       AND expires_at > clock_timestamp() AND ($3::uuid IS NULL OR user_id = $3)`,
      [purpose, sha256(code), expectedUser ?? null],
    );
    if (!action) fail(422, 'ACCOUNT_CODE_INVALID');
    return action;
  }

  private async finish(action: { id: string; userId: string }, change: AccountChange) {
    const { userId, id } = action;
    return this.db.tx(async (connection) => {
      const user = await connection.query(`SELECT 1 FROM users u WHERE u.id = $2 AND ${allowed} FOR UPDATE OF u`, [
        change.purpose,
        userId,
      ]);
      if (!user.rowCount) fail(422, 'ACCOUNT_CODE_INVALID');
      const consumed = await connection.query(
        'DELETE FROM account_actions WHERE id = $1 AND user_id = $2 AND expires_at > clock_timestamp()',
        [id, userId],
      );
      if (!consumed.rowCount) fail(422, 'ACCOUNT_CODE_INVALID');
      await connection.query('DELETE FROM account_actions WHERE user_id = $1', [userId]);
      await connection.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
      if (change.purpose === 'reset_password') {
        await connection.query('UPDATE users SET password_hash = $2 WHERE id = $1', [userId, change.passwordHash]);
      } else {
        await connection.query('DELETE FROM google_identities WHERE user_id = $1', [userId]);
        await connection.query(
          `UPDATE users SET active = false, email = NULL, name = 'Deleted account', password_hash = NULL,
            deleted_at = clock_timestamp() WHERE id = $1`,
          [userId],
        );
      }
      return success;
    });
  }

  async deliverOnce() {
    const config = accountMailConfig();
    if (!config) return false;
    const {
      rows: [job],
    } = await this.db.query<MailJob>(
      `WITH next AS (
         SELECT a.id FROM account_actions a JOIN users u ON u.id = a.user_id AND u.active
         WHERE a.delivered_at IS NULL AND a.attempts < 3 AND a.expires_at > clock_timestamp()
           AND a.available_at <= now() AND u.email IS NOT NULL
         ORDER BY a.available_at, a.id LIMIT 1 FOR UPDATE OF a SKIP LOCKED
       )
       UPDATE account_actions a SET attempts = a.attempts + 1, available_at = now() + interval '60 seconds'
       FROM next, users u WHERE a.id = next.id AND u.id = a.user_id
       RETURNING a.id, a.purpose, u.email, a.code_hash AS "codeHash"`,
    );
    if (!job) return false;
    if (await this.email.deliver(job, config))
      await this.db.query('UPDATE account_actions SET delivered_at = now() WHERE id = $1', [job.id]);
    return true;
  }

  async prune() {
    await this.db.query('DELETE FROM account_actions WHERE expires_at <= clock_timestamp()');
    await this.db.query('DELETE FROM google_proofs WHERE expires_at <= clock_timestamp()');
  }

  async deliveryStatus() {
    const {
      rows: [counts],
    } = await this.db.query<{ pending: number; failed: number; accepted: number }>(
      `SELECT count(*) FILTER (WHERE delivered_at IS NULL AND (attempts < 3 OR available_at > now()))::int AS pending,
        count(*) FILTER (WHERE delivered_at IS NULL AND attempts = 3 AND available_at <= now())::int AS failed,
        count(*) FILTER (WHERE delivered_at IS NOT NULL)::int AS accepted
       FROM (
         SELECT delivered_at, attempts, available_at, expires_at FROM account_actions
         UNION ALL
         SELECT delivered_at, attempts, available_at, expires_at FROM buyer_registration_codes
       ) mail WHERE expires_at > clock_timestamp()`,
    );
    return { configured: Boolean(accountMailConfig()), ...counts };
  }
}
