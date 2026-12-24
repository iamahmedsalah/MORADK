import { HttpException, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

import { Catalog } from './catalog.js';
import { Db, sha256 } from './db.js';
import { fail } from './errors.js';
import { audit, lockOrganization, type Actor } from './identity.js';
import type { Address } from './organizations.js';
import { priceLine, priceOrder, validatePacks, type DeliveryTerms } from './pricing.js';
import { confirmGroup, holdStock, commitStock, restoreStock } from './stock.js';

type CartRow = { supplierId: string | null; revision: number };
type CartLine = {
  offerId: string;
  packs: number;
  productName: string;
  variantName: string;
  saleUnit: string;
  unitsPerPack: number;
};
type CartView = CartRow & { supplierName: string | null; lines: CartLine[] };
type Reader = Pick<Db, 'query'>;
const cartLineSql = `SELECT l.offer_id AS "offerId", l.packs, p.name AS "productName", v.name AS "variantName",
  f.sale_unit AS "saleUnit", f.units_per_pack AS "unitsPerPack" FROM cart_lines l
  JOIN supplier_offers f ON f.id = l.offer_id JOIN product_variants v ON v.id = f.variant_id
  JOIN canonical_products p ON p.id = v.product_id WHERE l.buyer_id = $1 ORDER BY l.offer_id`;
const quoteMinutes = 10;

type Snapshot = {
  lines: (ReturnType<typeof priceLine> & {
    productId: string;
    productName: string;
    variantId: string;
    variantName: string;
    baseUnit: string;
    baseSize: string;
    saleUnit: string;
  })[];
  totals: ReturnType<typeof priceOrder>;
  supplierId: string;
  supplierName: string;
  address: Address;
  terms: DeliveryTerms;
  paymentMethod: 'cod';
  availabilityPromise: 'supplier_confirmation';
};
type Quote = { id: string; cartRevision: number; snapshot: Snapshot; expiresAt: Date };
type OrderState = 'placed' | 'accepted' | 'preparing' | 'dispatched' | 'delivered' | 'rejected' | 'cancelled';
type FulfillmentState = 'pending' | 'preparing' | 'dispatched' | 'delivered' | 'cancelled';
type SupplierState = Exclude<OrderState, 'placed' | 'cancelled'>;
type Order = {
  id: string;
  state: OrderState;
  fulfillmentState: FulfillmentState;
  paymentState: 'unpaid';
  createdAt: Date;
  snapshot: Snapshot;
};
type OrderEvent = { state: OrderState; createdAt: Date; reason: string | null };

const orderFields = `id, state, fulfillment_state AS "fulfillmentState", payment_state AS "paymentState",
  snapshot, created_at AS "createdAt"`;
const supplierTransitions: Partial<Record<OrderState, SupplierState[]>> = {
  placed: ['accepted', 'rejected'],
  accepted: ['preparing'],
  preparing: ['dispatched'],
  dispatched: ['delivered'],
};
const fulfillment: Record<OrderState, FulfillmentState> = {
  placed: 'pending',
  accepted: 'pending',
  preparing: 'preparing',
  dispatched: 'dispatched',
  delivered: 'delivered',
  rejected: 'cancelled',
  cancelled: 'cancelled',
};

@Injectable()
export class Commerce {
  constructor(
    private readonly db: Db,
    private readonly catalog: Catalog,
  ) {}

  private async cartView(connection: Reader, buyerId: string): Promise<CartView> {
    const {
      rows: [cart],
    } = await connection.query<CartView>(
      `SELECT c.supplier_id AS "supplierId",
      o.name AS "supplierName", c.revision, COALESCE(
        (SELECT jsonb_agg(to_jsonb(line) ORDER BY line."offerId") FROM (${cartLineSql}) line), '[]'
      ) AS lines FROM carts c LEFT JOIN organizations o ON o.id = c.supplier_id WHERE c.buyer_id = $1`,
      [buyerId],
    );
    return cart ?? { supplierId: null, supplierName: null, revision: 0, lines: [] };
  }

  cart(buyerId: string) {
    return this.cartView(this.db, buyerId);
  }

  async setLine(actor: Actor, offerId: string, packs: number, replaceSupplier: boolean) {
    const buyer = actor.organizationId;
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const {
        rows: [cart],
      } = await connection.query<CartRow>(
        `
        SELECT supplier_id AS "supplierId", revision FROM carts WHERE buyer_id = $1`,
        [buyer],
      );
      if (packs === 0) {
        const removed = await connection.query('DELETE FROM cart_lines WHERE buyer_id = $1 AND offer_id = $2', [
          buyer,
          offerId,
        ]);
        if (removed.rowCount) {
          await connection.query(
            `UPDATE carts SET revision = revision + 1, supplier_id = CASE WHEN EXISTS
            (SELECT 1 FROM cart_lines WHERE buyer_id = $1) THEN supplier_id ELSE NULL END WHERE buyer_id = $1`,
            [buyer],
          );
        }
        return this.cartView(connection, buyer);
      }
      const offer = await this.catalog.activeOffer(connection, offerId);
      if (!offer.available) fail(409, 'AVAILABILITY_STALE', { offerId });
      validatePacks(offer, packs);
      if (cart?.supplierId && cart.supplierId !== offer.supplierId) {
        if (!replaceSupplier) fail(409, 'DIFFERENT_SUPPLIER', { currentSupplierId: cart.supplierId });
        await connection.query('DELETE FROM cart_lines WHERE buyer_id = $1', [buyer]);
      }
      const {
        rows: [lineCount],
      } = await connection.query<{ count: number }>(
        `SELECT count(*)::int AS count
        FROM cart_lines WHERE buyer_id = $1 AND offer_id <> $2`,
        [buyer, offerId],
      );
      if (lineCount.count >= 50) fail(422, 'CART_LIMIT');
      await connection.query(
        `INSERT INTO carts (buyer_id, supplier_id, revision) VALUES ($1, $2, 1)
        ON CONFLICT (buyer_id) DO UPDATE SET supplier_id = EXCLUDED.supplier_id, revision = carts.revision + 1`,
        [buyer, offer.supplierId],
      );
      await connection.query(
        `INSERT INTO cart_lines (buyer_id, supplier_id, offer_id, packs) VALUES ($1, $2, $3, $4)
        ON CONFLICT (buyer_id, offer_id) DO UPDATE SET packs = EXCLUDED.packs`,
        [buyer, offer.supplierId, offerId, packs],
      );
      return this.cartView(connection, buyer);
    });
  }

  private async priceCart(connection: PoolClient, buyer: string, addressId: string) {
    const {
      rows: [cart],
    } = await connection.query<CartRow>(
      `
      SELECT supplier_id AS "supplierId", revision FROM carts WHERE buyer_id = $1`,
      [buyer],
    );
    const { rows: cartLines } = await connection.query<CartLine>(cartLineSql, [buyer]);
    if (!cart?.supplierId || !cartLines.length) fail(409, 'CART_EMPTY');
    const {
      rows: [address],
    } = await connection.query<Address>(
      `
      SELECT id, zone_code AS "zoneCode", label, details
      FROM addresses WHERE id = $1 AND organization_id = $2 AND archived_at IS NULL FOR SHARE`,
      [addressId, buyer],
    );
    if (!address) fail(404, 'ADDRESS_NOT_FOUND');
    const {
      rows: [terms],
    } = await connection.query<DeliveryTerms & { supplierName: string }>(
      `
      SELECT o.name AS "supplierName", s.minimum_subtotal_minor AS "minimumSubtotalMinor", c.shipping_minor AS "shippingMinor",
      c.free_shipping_from_minor AS "freeShippingFromMinor", c.delivery_days AS "deliveryDays"
      FROM supplier_terms s JOIN organizations o ON o.id = s.supplier_id AND o.approval = 'approved'
      JOIN coverage c ON c.supplier_id = s.supplier_id AND c.zone_code = $2
      WHERE s.supplier_id = $1 FOR SHARE OF s, c, o`,
      [cart.supplierId, address.zoneCode],
    );
    if (!terms) fail(422, 'COVERAGE_UNAVAILABLE');
    const packs = new Map(cartLines.map((line) => [line.offerId, line.packs]));
    const offers = await this.catalog.checkoutOffers(connection, [...packs.keys()], cart.supplierId);
    const lines = offers.map((offer) => {
      if (!offer.available) fail(409, 'AVAILABILITY_STALE', { offerId: offer.id });
      return {
        ...priceLine(offer, packs.get(offer.id)!),
        productId: offer.productId,
        productName: offer.productName,
        variantId: offer.variantId,
        variantName: offer.variantName,
        baseUnit: offer.baseUnit,
        baseSize: offer.baseSize,
        saleUnit: offer.saleUnit,
      };
    });
    const { supplierName, ...deliveryTerms } = terms;
    const snapshot: Snapshot = {
      lines,
      totals: priceOrder(lines, deliveryTerms),
      supplierId: cart.supplierId,
      supplierName,
      address,
      terms: deliveryTerms,
      paymentMethod: 'cod',
      availabilityPromise: 'supplier_confirmation',
    };
    return { cartRevision: cart.revision, snapshot, fingerprint: sha256(JSON.stringify(snapshot)) };
  }

  async quote(actor: Actor, address: string) {
    const buyer = actor.organizationId;
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const priced = await this.priceCart(connection, buyer, address);
      const {
        rows: [quote],
      } = await connection.query<Quote>(
        `INSERT INTO checkout_quotes
        (buyer_id, supplier_id, address_id, cart_revision, snapshot, fingerprint, expires_at)
        VALUES ($1, $2, $3, $4, $5, $6, clock_timestamp() + $7 * interval '1 minute')
        RETURNING id, cart_revision AS "cartRevision", snapshot, expires_at AS "expiresAt"`,
        [
          buyer,
          priced.snapshot.supplierId,
          address,
          priced.cartRevision,
          JSON.stringify(priced.snapshot),
          priced.fingerprint,
          quoteMinutes,
        ],
      );
      await holdStock(connection, buyer, quote.id, priced.snapshot.lines);
      return quote;
    });
  }

  async place(actor: Actor, key: string, quoteId: string) {
    const buyer = actor.organizationId;
    const fingerprint = sha256(quoteId);
    const result = await this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const {
        rows: [seen],
      } = await connection.query<{ fingerprint: string; response: Order }>(
        `
        SELECT fingerprint, response FROM idempotency_results
        WHERE buyer_id = $1 AND actor_id = $2 AND operation = 'order.place' AND key = $3`,
        [buyer, actor.userId, key],
      );
      if (seen) {
        if (seen.fingerprint !== fingerprint) fail(409, 'IDEMPOTENCY_MISMATCH');
        return seen.response;
      }
      const {
        rows: [quote],
      } = await connection.query<Quote & { fingerprint: string }>(
        `SELECT id,
        cart_revision AS "cartRevision", snapshot, fingerprint, expires_at AS "expiresAt" FROM checkout_quotes
        WHERE id = $1 AND buyer_id = $2`,
        [quoteId, buyer],
      );
      if (!quote) fail(404, 'QUOTE_NOT_FOUND');
      const used = await connection.query('SELECT 1 FROM orders WHERE quote_id = $1 AND buyer_id = $2', [
        quoteId,
        buyer,
      ]);
      if (used.rowCount) fail(409, 'QUOTE_ALREADY_USED');
      return confirmGroup(connection, quoteId, async () => {
        if (quote.expiresAt.getTime() <= Date.now()) fail(409, 'QUOTE_EXPIRED');
        const priced = await this.priceCart(connection, buyer, quote.snapshot.address.id);
        if (quote.expiresAt.getTime() <= Date.now()) fail(409, 'QUOTE_EXPIRED');
        if (quote.cartRevision !== priced.cartRevision || quote.fingerprint !== priced.fingerprint)
          fail(409, 'QUOTE_CHANGED');
        await commitStock(connection, quote.id, priced.snapshot.lines);
        const {
          rows: [order],
        } = await connection.query<Order>(
          `INSERT INTO orders
        (quote_id, buyer_id, supplier_id, total_minor, snapshot) VALUES ($1, $2, $3, $4, $5) RETURNING ${orderFields}`,
          [
            quote.id,
            buyer,
            quote.snapshot.supplierId,
            quote.snapshot.totals.totalMinor,
            JSON.stringify(quote.snapshot),
          ],
        );
        for (const line of quote.snapshot.lines) {
          await connection.query('INSERT INTO order_lines VALUES ($1, $2, $3)', [
            order.id,
            line.offerId,
            JSON.stringify(line),
          ]);
        }
        await this.record(connection, actor, order, quote.snapshot.supplierId);
        await connection.query(
          `INSERT INTO idempotency_results
        (buyer_id, actor_id, operation, key, fingerprint, response) VALUES ($1, $2, 'order.place', $3, $4, $5)`,
          [buyer, actor.userId, key, fingerprint, JSON.stringify(order)],
        );
        await connection.query('DELETE FROM cart_lines WHERE buyer_id = $1', [buyer]);
        await connection.query('UPDATE carts SET supplier_id = NULL, revision = revision + 1 WHERE buyer_id = $1', [
          buyer,
        ]);
        return order;
      });
    });
    if (result instanceof HttpException) throw result;
    return result;
  }

  private async record(connection: PoolClient, actor: Actor, order: Order, recipient: string, reason?: string) {
    await connection.query(
      `INSERT INTO order_status_events (order_id, state, actor_id, reason) VALUES ($1, $2, $3, $4)`,
      [order.id, order.state, actor.userId, reason ?? null],
    );
    const type = `order.${order.state}` as const;
    await audit(connection, actor, type, order.id);
    await connection.query(
      `INSERT INTO outbox_events (event_type, order_id, recipient_id, payload) VALUES ($1, $2, $3, $4)`,
      [type, order.id, recipient, JSON.stringify({ orderId: order.id, state: order.state })],
    );
  }

  private owner(actor: Actor) {
    return actor.role === 'supplier_staff' ? 'supplier_id' : 'buyer_id';
  }

  async list(actor: Actor, limit: number, offset: number) {
    const { rows } = await this.db.query<Order>(
      `SELECT ${orderFields} FROM orders
      WHERE ${this.owner(actor)} = $1 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
      [actor.organizationId, limit + 1, offset],
    );
    return { items: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null };
  }

  async order(actor: Actor, id: string) {
    const {
      rows: [order],
    } = await this.db.query<Order & { events: OrderEvent[] }>(
      `SELECT ${orderFields},
      (SELECT jsonb_agg(jsonb_build_object('state', s.state, 'createdAt', s.created_at, 'reason', s.reason) ORDER BY s.id)
        FROM order_status_events s WHERE s.order_id = orders.id) AS events
      FROM orders WHERE id = $1 AND ${this.owner(actor)} = $2`,
      [id, actor.organizationId],
    );
    if (!order) fail(404, 'ORDER_NOT_FOUND');
    return order;
  }

  async transition(actor: Actor, id: string, to: SupplierState | 'cancelled', reason?: string) {
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const {
        rows: [current],
      } = await connection.query<{ state: OrderState; buyerId: string; supplierId: string; quoteId: string }>(
        `
        SELECT state, quote_id AS "quoteId", buyer_id AS "buyerId", supplier_id AS "supplierId" FROM orders
        WHERE id = $1 AND ${this.owner(actor)} = $2 FOR UPDATE`,
        [id, actor.organizationId],
      );
      if (!current) fail(404, 'ORDER_NOT_FOUND');
      const isSupplier = actor.role === 'supplier_staff';
      const allowed = isSupplier
        ? to !== 'cancelled' && supplierTransitions[current.state]?.includes(to)
        : to === 'cancelled' && current.state === 'placed';
      if (!allowed) fail(409, 'INVALID_ORDER_TRANSITION', { state: current.state, target: to });
      if ((to === 'rejected' || to === 'cancelled') && !reason) fail(422, 'REASON_REQUIRED');
      const {
        rows: [order],
      } = await connection.query<Order>(
        `UPDATE orders SET state = $2,
        fulfillment_state = $3 WHERE id = $1 RETURNING ${orderFields}`,
        [id, to, fulfillment[to]],
      );
      if (to === 'rejected' || to === 'cancelled') await restoreStock(connection, current.quoteId);
      await this.record(connection, actor, order, isSupplier ? current.buyerId : current.supplierId, reason);
      return order;
    });
  }
}
