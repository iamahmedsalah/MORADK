import { HttpException } from '@nestjs/common';
import type { PoolClient } from 'pg';

import type { Db } from './db.js';
import { fail } from './errors.js';

type Line = { offerId: string; packs: number };

// Call only inside checkout's transaction. Lock first, then read competing holds in
// a new READ COMMITTED statement so a waiter sees the preceding buyer's commit.
export async function holdStock(db: PoolClient, buyer: string, quote: string, lines: Line[]) {
  const ids = lines.map((l) => l.offerId);
  if (!ids.length || new Set(ids).size !== ids.length) fail(409, 'QUOTE_CHANGED');
  await db.query(
    'SELECT offer_id FROM availability_records WHERE offer_id=ANY($1::uuid[]) ORDER BY offer_id FOR UPDATE',
    [ids],
  );
  const { rows } = await db.query<{ id: string; supplier: string; remaining: string | null }>(
    `
    SELECT a.offer_id AS id,f.supplier_id AS supplier,a.stock_packs - COALESCE((
      SELECT sum(h.packs) FROM stock_holds h JOIN checkout_quotes q ON q.id=h.quote_id
      WHERE h.offer_id=a.offer_id AND h.state='held' AND q.buyer_id<>$2 AND q.expires_at>statement_timestamp()
    ),0) AS remaining FROM availability_records a JOIN supplier_offers f ON f.id=a.offer_id
    WHERE a.offer_id=ANY($1::uuid[]) AND a.available AND a.expires_at>statement_timestamp()`,
    [ids, buyer],
  );
  const suppliers = new Set(rows.map((r) => r.supplier));
  if (rows.length !== ids.length || suppliers.size > 2) fail(409, 'AVAILABILITY_STALE');
  await db.query(
    `UPDATE stock_holds h SET state='released' FROM checkout_quotes q
    WHERE q.id=h.quote_id AND q.buyer_id=$1 AND h.state='held'`,
    [buyer],
  );
  for (const { offerId, packs } of lines) {
    const stock = rows.find((r) => r.id === offerId)!;
    if (stock.remaining === null && suppliers.size === 1) continue;
    if (stock.remaining === null || Number(stock.remaining) < packs) fail(409, 'AVAILABILITY_STALE');
    await db.query('INSERT INTO stock_holds(quote_id,offer_id,packs) VALUES($1,$2,$3)', [quote, offerId, packs]);
  }
}

export async function commitStock(db: PoolClient, quote: string, lines: Line[]) {
  const { rows } = await db.query<{ id: string; packs: number | null }>(
    `
    SELECT a.offer_id AS id,h.packs FROM availability_records a
    LEFT JOIN stock_holds h ON h.offer_id=a.offer_id AND h.quote_id=$1 AND h.state='held'
    WHERE a.offer_id=ANY($2::uuid[]) AND a.stock_packs IS NOT NULL ORDER BY a.offer_id FOR UPDATE OF a`,
    [quote, lines.map((l) => l.offerId)],
  );
  if (rows.some((r) => r.packs !== lines.find((l) => l.offerId === r.id)?.packs)) fail(409, 'QUOTE_CHANGED');
  const committed = await db.query(
    `UPDATE stock_holds h SET state='committed' FROM checkout_quotes q
    WHERE h.quote_id=$1 AND h.state='held' AND q.id=h.quote_id AND q.expires_at>clock_timestamp()`,
    [quote],
  );
  if (committed.rowCount !== rows.length) fail(409, 'QUOTE_CHANGED');
  for (const row of rows) {
    const result = await db.query(
      `UPDATE availability_records SET stock_packs=stock_packs-$2
      WHERE offer_id=$1 AND stock_packs >= $2 AND available AND expires_at>clock_timestamp()`,
      [row.id, row.packs],
    );
    if (!result.rowCount) fail(409, 'AVAILABILITY_STALE');
  }
}

// A rejection or cancellation restores the entire confirmation group once.
export async function restoreStock(db: PoolClient, quote: string) {
  await db.query(
    `SELECT a.offer_id FROM availability_records a JOIN stock_holds h ON h.offer_id=a.offer_id
    WHERE h.quote_id=$1 ORDER BY a.offer_id FOR UPDATE OF a`,
    [quote],
  );
  await db.query(
    `WITH restored AS (
    UPDATE stock_holds SET state='released' WHERE quote_id=$1 AND state='committed' RETURNING offer_id,packs
  ) UPDATE availability_records a SET stock_packs=a.stock_packs+r.packs FROM restored r WHERE a.offer_id=r.offer_id`,
    [quote],
  );
}

// Keep the buyer lock across rollback and release. Throw the returned business
// error only after the enclosing transaction commits the release.
export async function confirmGroup<T>(db: PoolClient, quote: string, confirm: () => Promise<T>) {
  await db.query('SAVEPOINT confirm_group');
  try {
    return await confirm();
  } catch (error) {
    if (!(error instanceof HttpException) || error.getStatus() >= 500) throw error;
    await db.query('ROLLBACK TO confirm_group');
    await db.query("UPDATE stock_holds SET state='released' WHERE quote_id=$1 AND state='held'", [quote]);
    return error;
  }
}

// Availability queries ignore expired holds immediately, even when the worker is offline.
export async function releaseExpiredStock(db: Db) {
  await db.query(`WITH expired AS (
    SELECT h.quote_id,h.offer_id FROM stock_holds h JOIN checkout_quotes q ON q.id=h.quote_id
    WHERE h.state='held' AND q.expires_at<=statement_timestamp()
    ORDER BY q.expires_at LIMIT 1000 FOR UPDATE OF h SKIP LOCKED
  ) UPDATE stock_holds h SET state='released' FROM expired e
    WHERE (h.quote_id,h.offer_id)=(e.quote_id,e.offer_id)`);
}
