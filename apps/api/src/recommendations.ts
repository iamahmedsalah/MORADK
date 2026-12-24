import { parseRecommendationRankingPolicy } from '@moradk/runtime-config';
import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

import { AllocationShadow } from './allocation-shadow.js';
import { basketStrategies, type Strategy } from './basket-strategies.js';
import { Catalog } from './catalog.js';
import { Db } from './db.js';
import { fail } from './errors.js';
import { lockOrganization, type Actor } from './identity.js';
import { TopsisShadow } from './topsis-shadow.js';

type BasketPayload = ReturnType<typeof basketStrategies>;
type Selection = { strategy: Strategy; selectedAt: Date };
type Snapshot = {
  payload: BasketPayload;
  zoneCode: string;
  expired: boolean;
  selectedStrategy: Strategy | null;
  selectedAt: Date | null;
};

const snapshotFields = `payload, delivery_zone_code AS "zoneCode", expires_at <= clock_timestamp() AS expired,
  selected_strategy AS "selectedStrategy", selected_at AS "selectedAt"`;

function selection(snapshot: Snapshot) {
  return snapshot.selectedStrategy && snapshot.selectedAt
    ? { strategy: snapshot.selectedStrategy, selectedAt: snapshot.selectedAt }
    : null;
}

async function lockCurrentInputs(
  connection: PoolClient,
  buyer: string,
  address: string,
  zone: string,
  revision: number,
) {
  const result = await connection.query(
    `SELECT 1 FROM carts c JOIN addresses a ON a.organization_id = c.buyer_id
     WHERE c.buyer_id = $1 AND a.id = $2 AND a.zone_code = $3 AND a.archived_at IS NULL AND c.revision = $4
     FOR SHARE OF c, a`,
    [buyer, address, zone, revision],
  );
  if (!result.rowCount) fail(409, 'RECOMMENDATION_INPUT_CHANGED');
}

function openSnapshot(snapshot: Snapshot | undefined) {
  if (!snapshot) fail(404, 'RECOMMENDATION_NOT_FOUND');
  if (snapshot.expired) fail(410, 'RECOMMENDATION_EXPIRED');
  return snapshot;
}

export async function pruneRecommendationSnapshots(db: Db) {
  await db.query(`WITH expired AS (
    SELECT id FROM recommendation_snapshots WHERE expires_at <= statement_timestamp()
    ORDER BY expires_at, id LIMIT 1000 FOR UPDATE SKIP LOCKED
  ) DELETE FROM recommendation_snapshots WHERE id IN (SELECT id FROM expired)`);
}

@Injectable()
export class Recommendations {
  private readonly allocation = process.env.RECOMMENDATION_ALLOCATION_PORT
    ? new AllocationShadow(Number(process.env.RECOMMENDATION_ALLOCATION_PORT))
    : undefined;
  private readonly rankingPolicy = parseRecommendationRankingPolicy(process.env.RECOMMENDATION_RANKING_POLICY);
  private readonly topsis = process.env.RECOMMENDATION_TOPSIS_PORT
    ? new TopsisShadow(Number(process.env.RECOMMENDATION_TOPSIS_PORT))
    : undefined;

  constructor(
    private readonly db: Db,
    private readonly catalog: Catalog,
  ) {}

  async create(actor: Actor, addressId: string, allowMultipleSuppliers: boolean, strategy?: Strategy) {
    const buyer = actor.organizationId;
    const basket = await this.catalog.eligibleBasketOptions(buyer, addressId);
    if (allowMultipleSuppliers && this.allocation) void this.allocation.run(basket.inputs);
    const payload = basketStrategies(basket, allowMultipleSuppliers, strategy, this.rankingPolicy);
    if (!payload.snapshotExpiresAt) return { ...payload, recommendationId: null, selection: null };

    const snapshot = await this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      await lockCurrentInputs(connection, buyer, addressId, basket.zoneCode, payload.cartRevision);
      const {
        rows: [record],
      } = await connection.query<{ id: string }>(
        `INSERT INTO recommendation_snapshots
         (buyer_id, address_id, delivery_zone_code, cart_revision, generated_at, expires_at, payload)
         SELECT $1, $2, $3, $4, $5, $6, $7 WHERE $6::timestamptz > statement_timestamp() RETURNING id`,
        [
          buyer,
          addressId,
          basket.zoneCode,
          payload.cartRevision,
          payload.generatedAt,
          payload.snapshotExpiresAt,
          JSON.stringify(payload),
        ],
      );
      if (!record) fail(410, 'RECOMMENDATION_EXPIRED');
      return { ...payload, recommendationId: record.id, selection: null };
    });
    const balanced = payload.results.find((result) => result.available && result.strategy === 'balanced');
    if (balanced?.available && this.rankingPolicy) {
      const supplierId = balanced.items[0]?.supplierId;
      if (supplierId) void this.topsis?.compare(basket.options, this.rankingPolicy, supplierId);
    }
    return snapshot;
  }

  async get(buyer: string, recommendationId: string) {
    const {
      rows: [record],
    } = await this.db.query<Snapshot>(
      `SELECT ${snapshotFields} FROM recommendation_snapshots WHERE id = $1 AND buyer_id = $2`,
      [recommendationId, buyer],
    );
    const snapshot = openSnapshot(record);
    return { ...snapshot.payload, recommendationId, selection: selection(snapshot) };
  }

  async select(actor: Actor, recommendationId: string, strategy: Strategy): Promise<Selection> {
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const {
        rows: [record],
      } = await connection.query<Snapshot>(
        `SELECT ${snapshotFields} FROM recommendation_snapshots WHERE id = $1 AND buyer_id = $2 FOR UPDATE`,
        [recommendationId, actor.organizationId],
      );
      const snapshot = openSnapshot(record);
      const existing = selection(snapshot);
      if (existing) {
        if (existing.strategy !== strategy) fail(409, 'RECOMMENDATION_ALREADY_SELECTED');
        return existing;
      }
      if (!snapshot.payload.results.some((result) => result.strategy === strategy && result.available)) {
        fail(422, 'RECOMMENDATION_STRATEGY_UNAVAILABLE');
      }
      const { addressId, cartRevision } = snapshot.payload;
      await lockCurrentInputs(connection, actor.organizationId, addressId, snapshot.zoneCode, cartRevision);
      const {
        rows: [selected],
      } = await connection.query<Selection>(
        `UPDATE recommendation_snapshots SET selected_strategy = $2, selected_at = statement_timestamp()
         WHERE id = $1 AND expires_at > statement_timestamp()
         RETURNING selected_strategy AS strategy, selected_at AS "selectedAt"`,
        [recommendationId, strategy],
      );
      if (!selected) fail(410, 'RECOMMENDATION_EXPIRED');
      return selected;
    });
  }
}
