import type { z } from 'zod';

import type { routes } from './contract.js';
import type { Db } from './db.js';

type Summary = z.output<typeof routes.operationsSummary.response>;
type AuditFilter = z.output<typeof routes.auditEvents.query>;
type AuditEntry = z.output<typeof routes.auditEvents.response>['items'][number];

export async function operationsSummary(db: Db, hours: number): Promise<Summary> {
  const { rows } = await db.query<Summary>(
    `WITH observation AS (
      SELECT now() AS observed_at, now() - make_interval(hours => $1) AS orders_from
    )
    SELECT observed_at AS "observedAt", orders_from AS "ordersFrom", orders.totals AS orders, outbox.totals AS outbox
    FROM observation
    CROSS JOIN LATERAL (
      SELECT jsonb_build_object(
        'placed', count(*) FILTER (WHERE state = 'placed'),
        'accepted', count(*) FILTER (WHERE state = 'accepted'),
        'preparing', count(*) FILTER (WHERE state = 'preparing'),
        'dispatched', count(*) FILTER (WHERE state = 'dispatched'),
        'delivered', count(*) FILTER (WHERE state = 'delivered'),
        'rejected', count(*) FILTER (WHERE state = 'rejected'),
        'cancelled', count(*) FILTER (WHERE state = 'cancelled')
      ) AS totals
      FROM orders WHERE created_at >= orders_from AND created_at <= observed_at
    ) orders
    CROSS JOIN LATERAL (
      SELECT jsonb_build_object(
        'ready', count(*) FILTER (WHERE status = 'pending' AND available_at <= observed_at),
        'scheduled', count(*) FILTER (WHERE status = 'pending' AND available_at > observed_at),
        'leased', count(*) FILTER (WHERE status = 'leased' AND lease_until > observed_at),
        'expiredLeases', count(*) FILTER (WHERE status = 'leased' AND lease_until <= observed_at),
        'dead', count(*) FILTER (WHERE status = 'dead'),
        'oldestReadyAt', min(available_at) FILTER (WHERE status = 'pending' AND available_at <= observed_at)
      ) AS totals
      FROM outbox_events WHERE status IN ('pending', 'leased', 'dead')
    ) outbox`,
    [hours],
  );
  return rows[0];
}

export async function listAuditEvents(db: Db, { action, subjectId, before, limit }: AuditFilter) {
  const { rows } = await db.query<AuditEntry>(
    `SELECT id::text, actor_id AS "actorId", organization_id AS "organizationId",
      action, subject_id AS "subjectId", created_at AS "createdAt"
    FROM audit_events
    WHERE ($1::bigint IS NULL OR id < $1) AND ($2::text IS NULL OR action = $2)
      AND ($3::uuid IS NULL OR subject_id = $3)
    ORDER BY audit_events.id DESC LIMIT $4`,
    [before, action, subjectId, limit + 1],
  );
  const items = rows.slice(0, limit);
  return { items, nextBefore: rows.length > limit ? items[items.length - 1].id : null };
}
