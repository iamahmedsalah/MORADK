import { Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

import { Db } from './db.js';
import { fail } from './errors.js';
import { audit, lockOrganization, type Actor, type Approval } from './identity.js';

export type Address = { id: string; zoneCode: string; label: string; details: string };
export type AddressInput = Omit<Address, 'id'>;
type ManagedAddress = Address & { isDefault: boolean };
export type Business = { id: string; slug: string; name: string; kind: 'buyer' | 'supplier'; approval: Approval };
type ProfileInput = { name: string; contactEmail: string | null; contactPhone: string | null };
type Profile = Omit<Business, 'kind'> & ProfileInput;
type CoverageZone = {
  zoneCode: string;
  shippingMinor: number;
  freeShippingFromMinor: number | null;
  deliveryDays: number;
};
type DeliverySettings = { minimumSubtotalMinor: number; zones: CoverageZone[] };

const addressFields = 'id, zone_code AS "zoneCode", label, details, is_default AS "isDefault"';
const profileFields = 'id, slug, name, approval, contact_email AS "contactEmail", contact_phone AS "contactPhone"';

async function requireZones(connection: PoolClient, codes: string[]) {
  const known = await connection.query('SELECT code FROM delivery_zones WHERE code = ANY($1::text[]) FOR SHARE', [
    codes,
  ]);
  if (known.rowCount !== codes.length) fail(422, 'DELIVERY_ZONE_UNKNOWN');
}

@Injectable()
export class Organizations {
  constructor(private readonly db: Db) {}

  async profile(actor: Actor) {
    const {
      rows: [profile],
    } = await this.db.query<Profile>(`SELECT ${profileFields} FROM organizations WHERE id = $1`, [
      actor.organizationId,
    ]);
    return profile;
  }

  async saveProfile(actor: Actor, profile: ProfileInput) {
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const {
        rows: [saved],
      } = await connection.query<Profile>(
        `UPDATE organizations SET name = $2, contact_email = $3, contact_phone = $4
        WHERE id = $1 RETURNING ${profileFields}`,
        [actor.organizationId, profile.name, profile.contactEmail, profile.contactPhone],
      );
      await audit(connection, actor, 'business.profile_updated', actor.organizationId);
      return saved;
    });
  }

  async addresses(buyerId: string) {
    const { rows } = await this.db.query<ManagedAddress>(
      `SELECT ${addressFields} FROM addresses WHERE organization_id = $1 AND archived_at IS NULL
      ORDER BY is_default DESC, label, id`,
      [buyerId],
    );
    return rows;
  }

  async zones() {
    const { rows } = await this.db.query<{ code: string; name: string }>(
      'SELECT code, name FROM delivery_zones ORDER BY name',
    );
    return rows;
  }

  async addAddress(actor: Actor, address: AddressInput) {
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      await requireZones(connection, [address.zoneCode]);
      const {
        rows: [created],
      } = await connection.query<ManagedAddress>(
        `
        INSERT INTO addresses (organization_id, zone_code, label, details, is_default)
        VALUES ($1, $2, $3, $4, NOT EXISTS (SELECT 1 FROM addresses WHERE organization_id = $1 AND archived_at IS NULL))
        RETURNING ${addressFields}`,
        [actor.organizationId, address.zoneCode, address.label, address.details],
      );
      await audit(connection, actor, 'address.created', created.id);
      return created;
    });
  }

  async updateAddress(actor: Actor, id: string, address: AddressInput) {
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const {
        rows: [updated],
      } = await connection.query<ManagedAddress>(
        `UPDATE addresses SET zone_code = $3, label = $4, details = $5
        WHERE organization_id = $1 AND id = $2 AND archived_at IS NULL
          AND EXISTS (SELECT 1 FROM delivery_zones WHERE code = $3 FOR SHARE) RETURNING ${addressFields}`,
        [actor.organizationId, id, address.zoneCode, address.label, address.details],
      );
      if (!updated) {
        const exists = await connection.query(
          'SELECT 1 FROM addresses WHERE organization_id = $1 AND id = $2 AND archived_at IS NULL',
          [actor.organizationId, id],
        );
        if (!exists.rowCount) fail(404, 'ADDRESS_NOT_FOUND');
        fail(422, 'DELIVERY_ZONE_UNKNOWN');
      }
      await audit(connection, actor, 'address.updated', id);
      return updated;
    });
  }

  async defaultAddress(actor: Actor, id: string) {
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      await connection.query('UPDATE addresses SET is_default = false WHERE organization_id = $1 AND is_default', [
        actor.organizationId,
      ]);
      const {
        rows: [selected],
      } = await connection.query<ManagedAddress>(
        `UPDATE addresses SET is_default = true WHERE organization_id = $1 AND id = $2 AND archived_at IS NULL
        RETURNING ${addressFields}`,
        [actor.organizationId, id],
      );
      if (!selected) fail(404, 'ADDRESS_NOT_FOUND');
      await audit(connection, actor, 'address.default_changed', id);
      return selected;
    });
  }

  async archiveAddress(actor: Actor, id: string) {
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const { rowCount } = await connection.query(
        `UPDATE addresses SET archived_at = now(), is_default = false
        WHERE organization_id = $1 AND id = $2 AND archived_at IS NULL`,
        [actor.organizationId, id],
      );
      if (!rowCount) fail(404, 'ADDRESS_NOT_FOUND');
      await connection.query(
        `UPDATE addresses SET is_default = true WHERE id = (
          SELECT id FROM addresses WHERE organization_id = $1 AND archived_at IS NULL ORDER BY label, id LIMIT 1
        ) AND NOT EXISTS (SELECT 1 FROM addresses WHERE organization_id = $1 AND is_default)`,
        [actor.organizationId],
      );
      await audit(connection, actor, 'address.archived', id);
      return { success: true as const };
    });
  }

  async deliverySettings(supplierId: string) {
    const {
      rows: [settings],
    } = await this.db.query<DeliverySettings>(
      `SELECT s.minimum_subtotal_minor AS "minimumSubtotalMinor", COALESCE((
        SELECT jsonb_agg(jsonb_build_object('zoneCode', c.zone_code, 'shippingMinor', c.shipping_minor,
          'freeShippingFromMinor', c.free_shipping_from_minor, 'deliveryDays', c.delivery_days) ORDER BY c.zone_code)
        FROM coverage c WHERE c.supplier_id = s.supplier_id
      ), '[]'::jsonb) AS zones FROM supplier_terms s WHERE s.supplier_id = $1`,
      [supplierId],
    );
    return settings ?? { minimumSubtotalMinor: null, zones: [] };
  }

  async saveDeliverySettings(actor: Actor, settings: DeliverySettings) {
    const supplierId = actor.organizationId;
    const zones = [...settings.zones].sort((left, right) => left.zoneCode.localeCompare(right.zoneCode));
    const codes = zones.map(({ zoneCode }) => zoneCode);
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      await requireZones(connection, codes);
      await connection.query(
        `INSERT INTO supplier_terms (supplier_id, minimum_subtotal_minor) VALUES ($1, $2)
        ON CONFLICT (supplier_id) DO UPDATE SET minimum_subtotal_minor = EXCLUDED.minimum_subtotal_minor`,
        [supplierId, settings.minimumSubtotalMinor],
      );
      await connection.query('DELETE FROM coverage WHERE supplier_id = $1 AND NOT (zone_code = ANY($2::text[]))', [
        supplierId,
        codes,
      ]);
      await connection.query(
        `INSERT INTO coverage (supplier_id, zone_code, shipping_minor, free_shipping_from_minor, delivery_days)
        SELECT $1, "zoneCode", "shippingMinor", "freeShippingFromMinor", "deliveryDays"
        FROM jsonb_to_recordset($2::jsonb) AS zone("zoneCode" text, "shippingMinor" integer,
          "freeShippingFromMinor" integer, "deliveryDays" integer)
        ON CONFLICT (supplier_id, zone_code) DO UPDATE SET shipping_minor = EXCLUDED.shipping_minor,
          free_shipping_from_minor = EXCLUDED.free_shipping_from_minor, delivery_days = EXCLUDED.delivery_days`,
        [supplierId, JSON.stringify(zones)],
      );
      const saved = { minimumSubtotalMinor: settings.minimumSubtotalMinor, zones };
      await audit(connection, actor, 'supplier.delivery_settings_updated', supplierId, saved);
      return saved;
    });
  }

  async businesses(approval: Approval | undefined, limit: number, offset: number) {
    const { rows } = await this.db.query<Business>(
      `SELECT id, slug, name, kind, approval FROM organizations
      WHERE kind IN ('buyer','supplier') AND ($1::approval_state IS NULL OR approval = $1)
      ORDER BY name, id LIMIT $2 OFFSET $3`,
      [approval ?? null, limit + 1, offset],
    );
    return { items: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null };
  }

  async approve(actor: Actor, id: string, state: 'approved' | 'rejected', reason: string) {
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const {
        rows: [business],
      } = await connection.query<Business>(
        `UPDATE organizations SET approval = $2
        WHERE id = $1 AND kind IN ('buyer','supplier') RETURNING id, slug, name, kind, approval`,
        [id, state],
      );
      if (!business) fail(404, 'BUSINESS_NOT_FOUND');
      await connection.query(
        `INSERT INTO business_approvals (organization_id, state, reason, reviewer_id)
        VALUES ($1, $2, $3, $4)`,
        [id, state, reason, actor.userId],
      );
      await audit(connection, actor, 'business.reviewed', id, { state });
      return business;
    });
  }
}
