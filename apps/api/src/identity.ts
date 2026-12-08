import { randomBytes } from 'node:crypto';

import { CanActivate, createParamDecorator, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { PoolClient } from 'pg';

import { auditDetails, type AuditAction } from './audit-details.js';
import { Db, sha256 } from './db.js';
import { fail } from './errors.js';
import { argonWritesEnabled, checkPassword, hashPassword } from './password.js';

export type Role = 'buyer_staff' | 'supplier_staff' | 'platform_admin';
export type Approval = 'pending' | 'approved' | 'rejected';
export type Actor = {
  userId: string;
  userName: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  approval: Approval;
  role: Role;
};
type AuthRequest = Request & { actor: Actor };

export const membership = `
  SELECT u.id AS "userId", u.name AS "userName", o.id AS "organizationId",
    o.name AS "organizationName", o.slug AS "organizationSlug", o.approval, m.role
  FROM memberships m JOIN users u ON u.id = m.user_id AND u.active
  JOIN organizations o ON o.id = m.organization_id
  AND ((o.kind = 'buyer' AND m.role = 'buyer_staff')
    OR (o.kind = 'supplier' AND m.role = 'supplier_staff')
    OR (o.kind = 'admin' AND m.role = 'platform_admin'))`;

export function tokenPair() {
  return {
    accessToken: randomBytes(32).toString('base64url'),
    refreshToken: randomBytes(32).toString('base64url'),
    expiresIn: 900,
  };
}

export async function startBuyerSession(
  connection: PoolClient,
  userId: string,
  organizationId: string,
  googleSubject: string | null = null,
) {
  const tokens = tokenPair();
  await connection.query(
    `INSERT INTO sessions
     (user_id, organization_id, access_hash, refresh_hash, access_expires_at, refresh_expires_at, google_subject)
     VALUES ($1, $2, $3, $4, now() + interval '15 minutes', now() + interval '30 days', $5)`,
    [userId, organizationId, sha256(tokens.accessToken), sha256(tokens.refreshToken), googleSubject],
  );
  return tokens;
}

export async function limitAuth(db: Db, keys: readonly { key: string; limit: number }[], code = 'LOGIN_RATE_LIMITED') {
  const limited = await db.tx(async (connection) => {
    // The same ordering across requests prevents account/IP lock inversions.
    let exceeded = false;
    for (const { key, limit } of keys) {
      const {
        rows: [row],
      } = await connection.query<{ attempts: number }>(
        `
          INSERT INTO login_limits VALUES ($1, 1, now() + interval '15 minutes')
          ON CONFLICT (key) DO UPDATE SET
            attempts = CASE WHEN login_limits.reset_at <= now() THEN 1 ELSE LEAST(login_limits.attempts + 1, 1000) END,
            reset_at = CASE WHEN login_limits.reset_at <= now() THEN EXCLUDED.reset_at ELSE login_limits.reset_at END
          RETURNING attempts`,
        [key],
      );
      exceeded ||= row.attempts > limit;
    }
    return exceeded;
  });
  if (limited) fail(429, code);
}

@Injectable()
export class Identity {
  constructor(private readonly db: Db) {}

  async login(email: string, password: string, organization: string, ip: string) {
    await limitAuth(this.db, [
      { key: `account:${sha256(email)}`, limit: 12 },
      { key: `ip:${sha256(ip)}`, limit: 60 },
    ]);
    const {
      rows: [user],
    } = await this.db.query<Actor & { passwordHash: string | null }>(
      `SELECT candidate.*, u.password_hash AS "passwordHash"
       FROM (${membership} WHERE u.email = $1 AND o.slug = $2) candidate
       JOIN users u ON u.id = candidate."userId"`,
      [email, organization],
    );
    const { valid, legacy } = await checkPassword(password, user?.passwordHash);
    if (!user?.passwordHash || !valid) fail(401, 'INVALID_CREDENTIALS');

    const replacement = legacy && argonWritesEnabled() ? await hashPassword(password) : undefined;
    if (replacement) {
      const updated = await this.db.query(
        'UPDATE users SET password_hash = $3 WHERE id = $1 AND password_hash = $2 AND active',
        [user.userId, user.passwordHash, replacement],
      );
      if (updated.rowCount) user.passwordHash = replacement;
      else {
        const latest = await this.db.query<{ password_hash: string | null }>(
          'SELECT password_hash FROM users WHERE id = $1 AND active',
          [user.userId],
        );
        const current = latest.rows[0]?.password_hash;
        if (!current || !(await checkPassword(password, current)).valid) fail(401, 'INVALID_CREDENTIALS');
        user.passwordHash = current;
      }
    }
    const tokens = tokenPair();
    const inserted = await this.db.query(
      `INSERT INTO sessions
      (user_id, organization_id, access_hash, refresh_hash, access_expires_at, refresh_expires_at)
      SELECT member."userId", member."organizationId", $3, $4, now() + interval '15 minutes', now() + interval '30 days'
      FROM (${membership} WHERE u.id = $1 AND o.id = $2 AND u.password_hash = $5 FOR SHARE OF u, m) member`,
      [user.userId, user.organizationId, sha256(tokens.accessToken), sha256(tokens.refreshToken), user.passwordHash],
    );
    if (!inserted.rowCount) fail(401, 'INVALID_CREDENTIALS');
    return tokens;
  }

  async authenticate(token: string | undefined) {
    if (!token || !/^Bearer [A-Za-z0-9_-]{43}$/.test(token)) fail(401, 'AUTH_REQUIRED');
    const {
      rows: [actor],
    } = await this.db.query<Actor>(
      `${membership} JOIN sessions s
      ON s.user_id = m.user_id AND s.organization_id = m.organization_id
      WHERE s.access_hash = $1 AND s.revoked_at IS NULL AND s.access_expires_at > now()`,
      [sha256(token.slice(7))],
    );
    if (!actor) fail(401, 'AUTH_REQUIRED');
    return actor;
  }

  async refresh(token: string) {
    const tokens = tokenPair();
    const changed = await this.db.query(
      `UPDATE sessions s SET access_hash = $2, refresh_hash = $3,
      access_expires_at = now() + interval '15 minutes'
      FROM users u WHERE u.id = s.user_id AND u.active AND s.refresh_hash = $1
      AND s.revoked_at IS NULL AND s.refresh_expires_at > now() + interval '15 minutes'`,
      [sha256(token), sha256(tokens.accessToken), sha256(tokens.refreshToken)],
    );
    if (!changed.rowCount) fail(401, 'AUTH_REQUIRED');
    return tokens;
  }

  async logout(token: string) {
    await this.db.query('UPDATE sessions SET revoked_at = now() WHERE refresh_hash = $1 AND revoked_at IS NULL', [
      sha256(token),
    ]);
    return { success: true as const };
  }
}

export const Public = () => SetMetadata('public', true);
export const Access = (roles: Role | readonly Role[]) => SetMetadata('role', roles);
export const Current = createParamDecorator(
  (_, execution: ExecutionContext) => execution.switchToHttp().getRequest<AuthRequest>().actor,
);

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly identity: Identity,
  ) {}

  async canActivate(execution: ExecutionContext) {
    const handlers = [execution.getHandler(), execution.getClass()];
    if (this.reflector.getAllAndOverride<boolean>('public', handlers)) return true;
    const request = execution.switchToHttp().getRequest<AuthRequest>();
    request.actor = await this.identity.authenticate(request.headers.authorization);
    const required = this.reflector.getAllAndOverride<Role | readonly Role[]>('role', handlers);
    const roles = typeof required === 'string' ? [required] : required;
    if (roles && !roles.includes(request.actor.role)) fail(403, 'FORBIDDEN');
    if (required && request.actor.approval !== 'approved') fail(403, 'BUSINESS_APPROVAL_REQUIRED');
    return true;
  }
}

export async function lockOrganization(connection: PoolClient, actor: Actor) {
  const {
    rows: [org],
  } = await connection.query<{ approval: Approval }>(
    `
    SELECT o.approval FROM organizations o JOIN memberships m ON o.id = m.organization_id
    JOIN users u ON u.id = m.user_id AND u.active
    WHERE o.id = $1 AND m.user_id = $2 AND m.role = $3 FOR UPDATE OF o FOR SHARE OF m, u`,
    [actor.organizationId, actor.userId, actor.role],
  );
  if (!org) fail(403, 'FORBIDDEN');
  if (org.approval !== 'approved') fail(403, 'BUSINESS_APPROVAL_REQUIRED');
}

export function audit(
  connection: PoolClient,
  actor: Actor,
  action: AuditAction,
  subject: string,
  details: unknown = {},
) {
  return connection.query(
    `INSERT INTO audit_events (actor_id, organization_id, action, subject_id, details)
    VALUES ($1, $2, $3, $4, $5)`,
    [actor.userId, actor.organizationId, action, subject, JSON.stringify(auditDetails(action, details))],
  );
}
