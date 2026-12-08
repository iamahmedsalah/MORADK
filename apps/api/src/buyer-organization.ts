import type { PoolClient } from 'pg';

import { fail } from './errors.js';

export async function createBuyerOrganization(connection: PoolClient, userId: string, slug: string, business: string) {
  const {
    rows: [organization],
  } = await connection.query<{ id: string }>(
    `INSERT INTO organizations (slug, name, kind) VALUES ($1, $2, 'buyer')
     ON CONFLICT (slug) DO NOTHING RETURNING id`,
    [slug, business],
  );
  if (!organization) fail(409, 'BUSINESS_SLUG_UNAVAILABLE');
  await connection.query("INSERT INTO memberships VALUES ($1, $2, 'buyer_staff')", [userId, organization.id]);
  await connection.query(
    "INSERT INTO business_approvals (organization_id, state, reason) VALUES ($1, 'pending', 'Self-service buyer registration')",
    [organization.id],
  );
  return organization.id;
}
