import { randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';
import type { PoolClient } from 'pg';
import { z } from 'zod';

import { accountMailConfig } from './account-mail.js';
import { createBuyerOrganization } from './buyer-organization.js';
import { Db, sha256 } from './db.js';
import { fail } from './errors.js';
import { audit, limitAuth, membership, startBuyerSession, type Actor } from './identity.js';
import { checkPassword } from './password.js';

type Organization = { id: string; slug: string; name: string; approval: Actor['approval'] };
type Proof = { subject: string; email: string; name: string; authoritative_email: boolean };
const googleClaims = z.object({
  iss: z.enum(['accounts.google.com', 'https://accounts.google.com']),
  sub: z.string().regex(/^[\x21-\x7e]{1,255}$/),
  aud: z.string(),
  nonce: z.string().regex(/^[a-f0-9]{64}$/),
  iat: z.number().int().positive(),
  exp: z.number().int().positive(),
  email: z.email().max(254),
  email_verified: z.literal(true),
  hd: z.hostname().optional(),
  name: z.string().optional(),
});
const futureIatAllowanceSeconds = 60;

function clientId() {
  const configured = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!configured) fail(404, 'GOOGLE_UNAVAILABLE');
  return configured;
}

function registrationEnabled() {
  return process.env.GOOGLE_REGISTRATION_ENABLED === 'true' && Boolean(accountMailConfig());
}

export function googleCapabilities() {
  const googleSignIn = Boolean(process.env.GOOGLE_CLIENT_ID?.trim());
  return { googleSignIn, googleRegistration: googleSignIn && registrationEnabled() };
}

async function consumeProof(connection: PoolClient, proof: string) {
  const result = await connection.query<Proof>(
    'DELETE FROM google_proofs WHERE proof_hash = $1 AND expires_at > now() RETURNING subject, email, name, authoritative_email',
    [sha256(proof)],
  );
  if (!result.rows[0]) fail(401, 'GOOGLE_FLOW_EXPIRED');
  return result.rows[0];
}

@Injectable()
export class GoogleIdentity {
  private readonly oauth = new OAuth2Client();

  constructor(private readonly db: Db) {}

  async challenge(ip: string) {
    clientId();
    await limitAuth(this.db, [{ key: `google-challenge:${sha256(ip)}`, limit: 40 }]);
    const nonce = randomBytes(32).toString('hex');
    await this.db.tx(async (connection) => {
      await connection.query('DELETE FROM google_challenges WHERE expires_at <= now()');
      await connection.query('DELETE FROM google_proofs WHERE expires_at <= now()');
      await connection.query(
        "INSERT INTO google_challenges (nonce_hash, expires_at) VALUES ($1, now() + interval '5 minutes')",
        [sha256(nonce)],
      );
    });
    return { nonce };
  }

  async exchange(idToken: string, nonce: string, ip: string) {
    const audience = clientId();
    await limitAuth(this.db, [{ key: `google-exchange:${sha256(ip)}`, limit: 40 }]);
    const validChallenge = await this.db.query(
      'SELECT 1 FROM google_challenges WHERE nonce_hash = $1 AND expires_at > now()',
      [sha256(nonce)],
    );
    if (!validChallenge.rowCount) fail(401, 'GOOGLE_FLOW_EXPIRED');
    let payload: unknown;
    try {
      payload = (await this.oauth.verifyIdToken({ idToken, audience })).getPayload();
    } catch {
      fail(401, 'GOOGLE_CREDENTIAL_INVALID');
    }
    const claims = googleClaims.safeParse(payload);
    if (!claims.success) fail(401, 'GOOGLE_CREDENTIAL_INVALID');
    const { sub: subject, aud, nonce: tokenNonce, iat, exp, email: claimedEmail, name: claimedName, hd } = claims.data;
    const now = Math.floor(Date.now() / 1000);
    if (aud !== audience || tokenNonce !== nonce || iat > now + futureIatAllowanceSeconds || exp <= now || exp <= iat)
      fail(401, 'GOOGLE_CREDENTIAL_INVALID');

    const email = claimedEmail.toLowerCase();
    const name = claimedName?.replaceAll('\u0000', '').trim().slice(0, 120) || email.slice(0, 120);
    const authoritative = email.endsWith('@gmail.com') || hd !== undefined;
    const proof = randomBytes(32).toString('base64url');
    return this.db.tx(async (connection) => {
      const consumed = await connection.query(
        'DELETE FROM google_challenges WHERE nonce_hash = $1 AND expires_at > now()',
        [sha256(nonce)],
      );
      if (!consumed.rowCount) fail(401, 'GOOGLE_FLOW_EXPIRED');
      await connection.query(`INSERT INTO google_proofs VALUES ($1, $2, $3, $4, $5, now() + interval '5 minutes')`, [
        sha256(proof),
        subject,
        email,
        name,
        authoritative,
      ]);
      const linked = await connection.query('SELECT 1 FROM google_identities WHERE subject = $1', [subject]);
      const organizations = await connection.query<Organization>(
        `SELECT member."organizationId" AS id, member."organizationSlug" AS slug,
         member."organizationName" AS name, member.approval
         FROM (${membership} JOIN google_identities g ON g.user_id = u.id
          WHERE g.subject = $1 AND m.role = 'buyer_staff') member ORDER BY slug`,
        [subject],
      );
      return { proof, organizations: organizations.rows, canRegister: registrationEnabled() && !linked.rowCount };
    });
  }

  async login(proof: string, organization: string) {
    clientId();
    return this.db.tx(async (connection) => {
      const { subject } = await consumeProof(connection, proof);
      const owner = await connection.query(
        `SELECT u.id FROM users u JOIN google_identities g ON g.user_id = u.id
         WHERE g.subject = $1 AND u.active FOR SHARE OF u`,
        [subject],
      );
      if (!owner.rowCount) fail(403, 'GOOGLE_ORGANIZATION_REQUIRED');
      const result = await connection.query<Actor>(
        `${membership} JOIN google_identities g ON g.user_id = u.id
         WHERE g.subject = $1 AND o.slug = $2 AND m.role = 'buyer_staff'
         FOR SHARE OF g, u, m`,
        [subject, organization],
      );
      const actor = result.rows[0];
      if (!actor) fail(403, 'GOOGLE_ORGANIZATION_REQUIRED');
      return startBuyerSession(connection, actor.userId, actor.organizationId, subject);
    });
  }

  async register(proof: string, slug: string, business: string) {
    clientId();
    if (!registrationEnabled()) fail(404, 'GOOGLE_UNAVAILABLE');
    return this.db.tx(async (connection) => {
      const account = await consumeProof(connection, proof);
      if (!account.authoritative_email) fail(409, 'GOOGLE_EMAIL_VERIFICATION_REQUIRED');
      const owner = await connection.query<{ id: string }>(
        'INSERT INTO users (email, name) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING RETURNING id',
        [account.email, account.name],
      );
      if (!owner.rows[0]) fail(409, 'GOOGLE_LINK_EXISTING');
      const { id: userId } = owner.rows[0];
      await this.insertLink(connection, userId, account);
      const organizationId = await createBuyerOrganization(connection, userId, slug, business);
      return startBuyerSession(connection, userId, organizationId, account.subject);
    });
  }

  async status(actor: Actor) {
    clientId();
    this.requireBuyer(actor);
    const result = await this.db.query<{ email: string | null; has_password: boolean }>(
      `SELECT g.email, (u.password_hash IS NOT NULL) AS has_password
       FROM users u LEFT JOIN google_identities g ON g.user_id = u.id WHERE u.id = $1`,
      [actor.userId],
    );
    if (!result.rows[0]) fail(401, 'AUTH_REQUIRED');
    const { email, has_password } = result.rows[0];
    const maskedEmail = email ? email.replace(/^(.).*(@.+)$/, '$1•••$2') : null;
    return { linked: email !== null, maskedEmail, canUnlink: Boolean(email && has_password) };
  }

  async link(actor: Actor, proof: string, password: string, ip: string) {
    clientId();
    const hash = await this.confirmPassword(actor, password, ip);
    await this.db.tx(async (connection) => {
      const account = await consumeProof(connection, proof);
      await this.lockCredential(connection, actor, hash);
      await this.insertLink(connection, actor.userId, account);
      await audit(connection, actor, 'identity.google_linked', actor.userId);
    });
    return { success: true as const };
  }

  async unlink(actor: Actor, password: string, ip: string) {
    clientId();
    const hash = await this.confirmPassword(actor, password, ip);
    await this.db.tx(async (connection) => {
      await this.lockCredential(connection, actor, hash);
      await connection.query('DELETE FROM google_identities WHERE user_id = $1', [actor.userId]);
      await audit(connection, actor, 'identity.google_unlinked', actor.userId);
    });
    return { success: true as const };
  }

  private requireBuyer(actor: Actor) {
    if (actor.role !== 'buyer_staff') fail(403, 'FORBIDDEN');
  }

  private async confirmPassword(actor: Actor, password: string, ip: string) {
    this.requireBuyer(actor);
    await limitAuth(this.db, [
      { key: `google-password:${actor.userId}`, limit: 12 },
      { key: `google-password-ip:${sha256(ip)}`, limit: 60 },
    ]);
    const result = await this.db.query<{ password_hash: string | null }>(
      'SELECT password_hash FROM users WHERE id = $1 AND active',
      [actor.userId],
    );
    const stored = result.rows[0]?.password_hash;
    if (!(await checkPassword(password, stored)).valid || !stored) fail(403, 'PASSWORD_CONFIRMATION_FAILED');
    return stored;
  }

  private async lockCredential(connection: PoolClient, actor: Actor, hash: string) {
    const matching = await connection.query(
      `${membership} WHERE u.id = $1 AND o.id = $2 AND u.password_hash = $3
       AND m.role = 'buyer_staff' FOR UPDATE OF u FOR SHARE OF m`,
      [actor.userId, actor.organizationId, hash],
    );
    if (!matching.rowCount) fail(403, 'PASSWORD_CONFIRMATION_FAILED');
  }

  private async insertLink(connection: PoolClient, userId: string, account: Proof) {
    const linked = await connection.query(
      'INSERT INTO google_identities (subject, user_id, email) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
      [account.subject, userId, account.email],
    );
    if (!linked.rowCount) fail(409, 'GOOGLE_LINK_EXISTING');
  }
}
