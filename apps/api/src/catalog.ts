import { HttpException, Injectable } from '@nestjs/common';
import type { PoolClient } from 'pg';

import { approximateVoiceMatches, type CatalogProduct } from './catalog-discovery.js';
import { Db } from './db.js';
import { fail } from './errors.js';
import { audit, lockOrganization, type Actor } from './identity.js';
import { maxSalePacks, priceLine, priceOrder, type DeliveryTerms, type PriceOffer, type Tier } from './pricing.js';
import { maxVoiceCandidates, parseVoiceTranscript } from './voice-search.js';

export type Offer = PriceOffer & {
  supplierId: string;
  supplierName: string;
  productId: string;
  productName: string;
  variantId: string;
  variantName: string;
  baseUnit: string;
  baseSize: string;
  saleUnit: string;
  available: boolean;
  availabilityObservedAt: Date;
  availabilityExpiresAt: Date;
  validUntil: Date | null;
};
export type OfferUpdate = {
  stockPacks?: number;
  available: boolean;
  tiers: Tier[];
  minimumPacks: number;
  incrementPacks: number;
};
export type OfferInput = OfferUpdate & {
  variantId: string;
  saleUnit: string;
  unitsPerPack: number;
  taxBasisPoints: number;
  taxIncluded: boolean;
  supplierSku?: string | null;
};
type ManagedOffer = Offer & { stockPacks: number | null; active: boolean; supplierSku: string | null };
type VariantInput = { name: string; baseUnit: string; baseSize: string; gtin?: string | null };
type Variant = Omit<VariantInput, 'gtin'> & { id: string; gtin: string | null };
type ManagedVariant = Variant & { mergedIntoId: string | null };
type StoredVariant = ManagedVariant & { productId: string };
export type ProductInput = {
  name: string;
  nameEn?: string;
  category: string;
  brand: string;
  aliases: string[];
  variants: VariantInput[];
};
type Reader = Pick<Db, 'query'>;
type ComparisonRow = ({ id: null } | (Offer & DeliveryTerms)) & { generatedAt: Date };
type BasketOffer = Offer &
  DeliveryTerms & { remainingPacks: string | null; requestedOfferId: string; requestedPacks: number };
type BasketRow = ({ id: null } | BasketOffer) & {
  cartRevision: number;
  lineCount: number;
  generatedAt: Date;
  zoneCode: string;
};

const ineligiblePriceCodes = ['INVALID_PACK_QUANTITY', 'PRICE_UNAVAILABLE', 'SUPPLIER_MINIMUM_NOT_MET'];

function offerExpiry(offer: Offer) {
  return Math.min(offer.availabilityExpiresAt.getTime(), offer.validUntil?.getTime() ?? Infinity);
}

function ineligiblePrice(error: unknown) {
  const response = error instanceof HttpException ? error.getResponse() : null;
  return (
    response &&
    typeof response === 'object' &&
    'code' in response &&
    typeof response.code === 'string' &&
    ineligiblePriceCodes.includes(response.code)
  );
}

const offerSelect = (includeActive = false) => `
  SELECT f.id, f.supplier_id AS "supplierId", o.name AS "supplierName", p.id AS "productId", p.name AS "productName",
    v.id AS "variantId", v.name AS "variantName", v.base_unit AS "baseUnit", v.base_size::text AS "baseSize",
    f.sale_unit AS "saleUnit", f.units_per_pack AS "unitsPerPack", f.minimum_packs AS "minimumPacks",
    f.increment_packs AS "incrementPacks", f.tax_basis_points AS "taxBasisPoints", f.tax_included AS "taxIncluded",
    f.version, f.valid_until AS "validUntil", (a.available AND a.expires_at > clock_timestamp()) AS available,
    a.observed_at AS "availabilityObservedAt", a.expires_at AS "availabilityExpiresAt",
    COALESCE((SELECT jsonb_agg(jsonb_build_object('fromPacks', t.from_packs, 'unitPriceMinor', t.unit_price_minor)
      ORDER BY t.from_packs) FROM offer_price_tiers t WHERE t.offer_id = f.id), '[]'::jsonb) AS tiers
    ${includeActive ? ', f.active, f.supplier_sku AS "supplierSku", a.stock_packs::float8 AS "stockPacks"' : ''}
  FROM supplier_offers f JOIN organizations o ON o.id = f.supplier_id
  JOIN availability_records a ON a.offer_id = f.id
  JOIN product_variants v ON v.id = f.variant_id JOIN canonical_products p ON p.id = v.product_id`;

const sellable = `f.active AND p.active AND o.approval = 'approved'
  AND (f.valid_until IS NULL OR f.valid_until > clock_timestamp())`;
const variantFields = 'v.id, v.name, v.base_unit AS "baseUnit", v.base_size::text AS "baseSize", v.gtin';
const managedVariantFields = `${variantFields}, v.merged_into_id AS "mergedIntoId"`;
const matchingGtin = `v.gtin ~ '^[0-9]{8}$|^[0-9]{12,14}$' AND lpad(v.gtin, 14, '0')`;

async function validateVariant(
  connection: PoolClient,
  productId: string,
  input: VariantInput,
  id: string | null = null,
) {
  const unit = await connection.query('SELECT 1 FROM unit_definitions WHERE code = $1 FOR SHARE', [input.baseUnit]);
  if (!unit.rowCount) fail(422, 'CATALOG_UNIT_UNKNOWN');
  const gtin = input.gtin?.padStart(14, '0') ?? null;
  if (gtin) {
    const {
      rows: [conflict],
    } = await connection.query<{ variantId: string; productId: string }>(
      `SELECT v.id AS "variantId", v.product_id AS "productId" FROM product_variants v
      WHERE ${matchingGtin} = $1 AND v.id IS DISTINCT FROM $2::uuid ORDER BY v.id LIMIT 1`,
      [gtin, id],
    );
    if (conflict) fail(409, 'GTIN_ALREADY_EXISTS', conflict);
  }
  const {
    rows: [duplicate],
  } = await connection.query<{ variantId: string }>(
    `SELECT id AS "variantId" FROM product_variants WHERE product_id = $1 AND merged_into_id IS NULL
    AND lower(name) = lower($2) AND base_unit = $3 AND base_size = $4 AND id IS DISTINCT FROM $5::uuid
    ORDER BY id LIMIT 1`,
    [productId, input.name, input.baseUnit, input.baseSize, id],
  );
  if (duplicate) fail(409, 'VARIANT_ALREADY_EXISTS', duplicate);
  return gtin;
}

async function insertVariant(connection: PoolClient, productId: string, input: VariantInput) {
  const gtin = await validateVariant(connection, productId, input);
  const {
    rows: [created],
  } = await connection.query<ManagedVariant>(
    `INSERT INTO product_variants AS v (product_id, name, base_unit, base_size, gtin) VALUES ($1,$2,$3,$4,$5)
    RETURNING ${managedVariantFields}`,
    [productId, input.name, input.baseUnit, input.baseSize, gtin],
  );
  return created;
}

async function hasOffers(connection: PoolClient, variantId: string) {
  const result = await connection.query('SELECT 1 FROM supplier_offers WHERE variant_id = $1 LIMIT 1', [variantId]);
  return Boolean(result.rowCount);
}

async function requireAvailableSku(
  connection: PoolClient,
  supplierId: string,
  sku: string | null,
  id: string | null = null,
) {
  if (sku === null) return;
  const claimed = await connection.query(
    'SELECT 1 FROM supplier_offers WHERE supplier_id = $1 AND supplier_sku = $2 AND id IS DISTINCT FROM $3::uuid',
    [supplierId, sku, id],
  );
  if (claimed.rowCount) fail(409, 'SUPPLIER_SKU_ALREADY_EXISTS');
}

function orderedTiers({ tiers: input, minimumPacks, incrementPacks }: OfferUpdate) {
  const tiers = [...input].sort((a, b) => a.fromPacks - b.fromPacks);
  if (
    tiers[0]?.fromPacks !== minimumPacks ||
    new Set(tiers.map((tier) => tier.fromPacks)).size !== tiers.length ||
    tiers.some((tier) => (tier.fromPacks - minimumPacks) % incrementPacks !== 0)
  )
    fail(422, 'INVALID_PRICE_TIERS');
  return tiers;
}

async function writeOfferTerms(
  connection: PoolClient,
  id: string,
  tiers: Tier[],
  available: boolean,
  stockPacks?: number,
) {
  await connection.query('DELETE FROM offer_price_tiers WHERE offer_id = $1', [id]);
  for (const tier of tiers) {
    await connection.query('INSERT INTO offer_price_tiers VALUES ($1,$2,$3)', [
      id,
      tier.fromPacks,
      tier.unitPriceMinor,
    ]);
  }
  await connection.query(
    `INSERT INTO availability_records (offer_id, available, observed_at, expires_at)
    VALUES ($1, $2, now(), now() + interval '7 days') ON CONFLICT (offer_id) DO UPDATE
    SET available = EXCLUDED.available, observed_at = EXCLUDED.observed_at, expires_at = EXCLUDED.expires_at`,
    [id, available],
  );
  if (stockPacks !== undefined) {
    const result = await connection.query(
      `UPDATE availability_records SET stock_packs=$2 WHERE offer_id=$1
      AND $2 >= (SELECT COALESCE(sum(h.packs),0) FROM stock_holds h JOIN checkout_quotes q ON q.id=h.quote_id
      WHERE h.offer_id=$1 AND h.state='held' AND q.expires_at>statement_timestamp())`,
      [id, stockPacks],
    );
    if (!result.rowCount) fail(409, 'STOCK_BELOW_HELD');
  }
}

@Injectable()
export class Catalog {
  constructor(private readonly db: Db) {}

  async products(filter: { search?: string; limit: number; offset: number }) {
    const { search, limit, offset } = filter;
    const { rows } = await this.db.query<CatalogProduct>(
      `
      SELECT p.id, p.name, c.name AS category, b.name AS brand FROM canonical_products p
      JOIN categories c ON c.id = p.category_id JOIN brands b ON b.id = p.brand_id
      WHERE p.active AND ($1::text IS NULL OR strpos(lower(p.name), lower($1)) > 0
        OR strpos(lower(b.name), lower($1)) > 0 OR EXISTS (
          SELECT 1 FROM product_aliases pa WHERE pa.product_id = p.id AND strpos(lower(pa.alias), lower($1)) > 0))
      ORDER BY p.name, p.id LIMIT $2 OFFSET $3`,
      [search ?? null, limit + 1, offset],
    );
    return { items: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null };
  }

  async voiceSearch(transcript: string) {
    const lines = parseVoiceTranscript(transcript);
    const terms = [
      ...new Set(
        lines.flatMap(({ term, originalTerm }) => (originalTerm ? [originalTerm, term] : [term])).filter(Boolean),
      ),
    ];
    const { rows } = await this.db.query<CatalogProduct & { term: string }>(
      `SELECT input.term, candidate.*
      FROM unnest($1::text[]) AS input(term)
      CROSS JOIN LATERAL (SELECT catalog_search_key(term) AS key) search
      JOIN LATERAL (
        SELECT p.id, p.name, c.name AS category, b.name AS brand FROM canonical_products p
        JOIN categories c ON c.id = p.category_id JOIN brands b ON b.id = p.brand_id
        WHERE p.active AND search.key <> '' AND (search.key IN (catalog_search_key(p.name), catalog_search_key(p.name_en),
          catalog_search_key(p.name || ' ' || b.name), catalog_search_key(b.name || ' ' || p.name)) OR EXISTS (
          SELECT 1 FROM product_aliases pa WHERE pa.product_id = p.id AND catalog_search_key(pa.alias) = search.key))
        ORDER BY p.name, b.name, p.id LIMIT $2
      ) candidate ON TRUE
      ORDER BY input.term, candidate.name, candidate.brand, candidate.id`,
      [terms, maxVoiceCandidates],
    );
    const byTerm = new Map<string, CatalogProduct[]>();
    for (const { term, ...product } of rows) {
      const candidates = byTerm.get(term) ?? [];
      candidates.push(product);
      byTerm.set(term, candidates);
    }
    const missing = [
      ...new Set(
        lines
          .filter(
            ({ term, originalTerm }) =>
              term && !byTerm.has(term) && !(originalTerm && byTerm.has(originalTerm)) && !/^\p{Nd}/u.test(term),
          )
          .map(({ term }) => term),
      ),
    ];
    const approximate = new Map<string, CatalogProduct[]>();
    if (missing.length) {
      const fallback = await approximateVoiceMatches(this.db, missing, maxVoiceCandidates);
      for (const { term, ...product } of fallback.rows) {
        const candidates = approximate.get(term) ?? [];
        candidates.push(product);
        approximate.set(term, candidates);
      }
    }
    return {
      lines: lines.map(({ source, term, originalTerm, quantity, unit, packaging, size, intent }) => {
        const alternatives = approximate.get(term);
        const exact = (originalTerm && byTerm.get(originalTerm)) || byTerm.get(term);
        const candidates = exact ?? alternatives ?? [];
        const status = candidates.length > 1 ? 'ambiguous' : candidates.length === 1 ? 'matched' : 'not_found';
        return {
          source,
          intent,
          ...(packaging && { packaging }),
          ...(size && { size }),
          quantity,
          unit,
          status,
          candidates,
          ...(!exact && alternatives && { matchType: 'approximate' as const }),
        };
      }),
    };
  }

  async product(id: string) {
    const {
      rows: [product],
    } = await this.db.query<CatalogProduct>(
      `
      SELECT p.id, p.name, c.name AS category, b.name AS brand FROM canonical_products p
      JOIN categories c ON c.id = p.category_id JOIN brands b ON b.id = p.brand_id
      WHERE p.id = $1 AND p.active`,
      [id],
    );
    if (!product) fail(404, 'PRODUCT_NOT_FOUND');
    return product;
  }

  async createProduct(actor: Actor, input: ProductInput) {
    return this.editCatalog(actor, (connection) => this.insertProduct(connection, actor, input));
  }

  async previewProductImport<T>(
    actor: Actor,
    evaluate: (create: (input: ProductInput) => Promise<{ id: string }>) => Promise<T>,
  ) {
    return this.editCatalog(actor, async (connection) => {
      await connection.query('SAVEPOINT catalog_preview');
      try {
        return await evaluate(async (input) => {
          await connection.query('SAVEPOINT catalog_preview_row');
          try {
            const result = await this.insertProduct(connection, actor, input);
            await connection.query('RELEASE SAVEPOINT catalog_preview_row');
            return result;
          } catch (error) {
            await connection.query('ROLLBACK TO SAVEPOINT catalog_preview_row');
            await connection.query('RELEASE SAVEPOINT catalog_preview_row');
            throw error;
          }
        });
      } finally {
        await connection.query('ROLLBACK TO SAVEPOINT catalog_preview');
      }
    });
  }

  private async insertProduct(connection: PoolClient, actor: Actor, input: ProductInput) {
    await connection.query('INSERT INTO brands (name) VALUES ($1) ON CONFLICT DO NOTHING', [input.brand]);
    const {
      rows: [brand],
    } = await connection.query<{ id: string }>('SELECT id FROM brands WHERE name = $1 FOR UPDATE', [input.brand]);
    await connection.query('INSERT INTO categories (name) VALUES ($1) ON CONFLICT DO NOTHING', [input.category]);
    const {
      rows: [product],
    } = await connection.query<{ id: string }>(
      `INSERT INTO canonical_products (name, brand_id, category_id, name_en)
        SELECT $1, $2, c.id, $4 FROM categories c WHERE c.name = $3 AND NOT EXISTS (
          SELECT 1 FROM canonical_products p
          WHERE p.brand_id = $2 AND p.category_id = c.id AND lower(p.name) = lower($1)
        ) RETURNING id`,
      [input.name, brand.id, input.category, input.nameEn ?? null],
    );
    if (!product) fail(409, 'PRODUCT_ALREADY_EXISTS');

    const aliases = [...new Set(input.aliases)];
    await connection.query('INSERT INTO product_aliases (product_id, alias) SELECT $1, unnest($2::text[])', [
      product.id,
      aliases,
    ]);
    const variants: Variant[] = [];
    for (const inputVariant of input.variants) {
      const { mergedIntoId: _mergedIntoId, ...created } = await insertVariant(connection, product.id, inputVariant);
      variants.push(created);
    }
    await audit(connection, actor, 'catalog.product_created', product.id);
    return { id: product.id, active: true, ...input, aliases, variants };
  }

  private editCatalog<T>(actor: Actor, run: (connection: PoolClient) => Promise<T>) {
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      // Normalize and check GTINs across all admin organizations, including older unpadded records.
      await connection.query('SELECT pg_advisory_xact_lock(681562923)');
      return run(connection);
    });
  }

  async adminVariants(productId: string, limit: number, offset: number) {
    const product = await this.db.query('SELECT 1 FROM canonical_products WHERE id = $1', [productId]);
    if (!product.rowCount) fail(404, 'PRODUCT_NOT_FOUND');
    const { rows } = await this.db.query<ManagedVariant>(
      `SELECT ${managedVariantFields} FROM product_variants v WHERE v.product_id = $1
      ORDER BY v.name, v.id LIMIT $2 OFFSET $3`,
      [productId, limit + 1, offset],
    );
    return { items: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null };
  }

  async createVariant(actor: Actor, productId: string, input: VariantInput) {
    return this.editCatalog(actor, async (connection) => {
      const product = await connection.query('SELECT 1 FROM canonical_products WHERE id = $1', [productId]);
      if (!product.rowCount) fail(404, 'PRODUCT_NOT_FOUND');
      const created = await insertVariant(connection, productId, input);
      await audit(connection, actor, 'catalog.variant_created', created.id, { productId });
      return created;
    });
  }

  async updateVariant(actor: Actor, id: string, input: VariantInput) {
    return this.editCatalog(actor, async (connection) => {
      const {
        rows: [current],
      } = await connection.query<StoredVariant>(
        `SELECT ${managedVariantFields}, v.product_id AS "productId" FROM product_variants v
        WHERE v.id = $1 AND v.merged_into_id IS NULL FOR UPDATE`,
        [id],
      );
      if (!current) fail(404, 'VARIANT_NOT_FOUND');
      if (input.baseUnit !== current.baseUnit || Number(input.baseSize) !== Number(current.baseSize)) {
        const merged = await connection.query('SELECT 1 FROM product_variants WHERE merged_into_id = $1 LIMIT 1', [id]);
        if (merged.rowCount || (await hasOffers(connection, id))) fail(409, 'VARIANT_PACK_IN_USE');
      }
      const gtin = await validateVariant(connection, current.productId, input, id);
      const {
        rows: [edited],
      } = await connection.query<ManagedVariant>(
        `UPDATE product_variants AS v SET name = $2, base_unit = $3, base_size = $4,
        gtin = CASE WHEN $6 THEN $5 ELSE gtin END WHERE v.id = $1 RETURNING ${managedVariantFields}`,
        [id, input.name, input.baseUnit, input.baseSize, gtin, input.gtin !== undefined],
      );
      await audit(connection, actor, 'catalog.variant_updated', id, { productId: current.productId });
      return edited;
    });
  }

  async mergeVariant(actor: Actor, id: string, targetId: string, reason: string) {
    if (id === targetId) fail(422, 'VARIANT_MERGE_SELF');
    return this.editCatalog(actor, async (connection) => {
      const { rows } = await connection.query<StoredVariant>(
        `SELECT ${managedVariantFields}, v.product_id AS "productId" FROM product_variants v
        WHERE v.id = ANY($1::uuid[]) ORDER BY v.id FOR UPDATE`,
        [[id, targetId]],
      );
      const source = rows.find((variant) => variant.id === id);
      const target = rows.find((variant) => variant.id === targetId);
      if (!source || !target || target.mergedIntoId) fail(404, 'VARIANT_NOT_FOUND');
      if (source.mergedIntoId === targetId) {
        const { productId: _productId, ...merged } = source;
        return merged;
      }
      if (source.mergedIntoId) fail(409, 'VARIANT_ALREADY_MERGED');
      if (
        source.productId !== target.productId ||
        source.baseUnit !== target.baseUnit ||
        source.baseSize !== target.baseSize
      ) {
        fail(422, 'VARIANT_MERGE_INCOMPATIBLE');
      }
      if (source.gtin && target.gtin && source.gtin.padStart(14, '0') !== target.gtin.padStart(14, '0')) {
        fail(409, 'VARIANT_MERGE_GTIN_CONFLICT');
      }
      if (await hasOffers(connection, id)) fail(409, 'VARIANT_HAS_OFFERS');
      const {
        rows: [merged],
      } = await connection.query<ManagedVariant>(
        `UPDATE product_variants AS v SET merged_into_id = $2, gtin = NULL WHERE id = $1 RETURNING ${managedVariantFields}`,
        [id, targetId],
      );
      await connection.query('UPDATE product_variants SET merged_into_id = $2 WHERE merged_into_id = $1', [
        id,
        targetId,
      ]);
      if (source.gtin && !target.gtin) {
        await connection.query('UPDATE product_variants SET gtin = $2 WHERE id = $1', [targetId, source.gtin]);
      }
      await audit(connection, actor, 'catalog.variant_merged', id, { targetVariantId: targetId, reason });
      return merged;
    });
  }

  async setProductStatus(actor: Actor, id: string, active: boolean) {
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const result = await connection.query('UPDATE canonical_products SET active = $2 WHERE id = $1', [id, active]);
      if (!result.rowCount) fail(404, 'PRODUCT_NOT_FOUND');
      await audit(connection, actor, 'catalog.product_status_changed', id, { active });
      return { id, active };
    });
  }

  async supplierVariants({
    search,
    gtin,
    limit,
    offset,
  }: {
    search?: string;
    gtin?: string;
    limit: number;
    offset: number;
  }) {
    const { rows } = await this.db.query<Variant & { productId: string; productName: string }>(
      `SELECT ${variantFields}, p.id AS "productId", p.name AS "productName"
      FROM product_variants v JOIN canonical_products p ON p.id = v.product_id
      JOIN brands b ON b.id = p.brand_id
      WHERE p.active AND v.merged_into_id IS NULL AND ($4::text IS NULL OR (${matchingGtin} = $4))
      AND ($1::text IS NULL OR strpos(lower(p.name), lower($1)) > 0
        OR strpos(lower(b.name), lower($1)) > 0 OR strpos(lower(v.name), lower($1)) > 0 OR EXISTS (
          SELECT 1 FROM product_aliases pa WHERE pa.product_id = p.id AND strpos(lower(pa.alias), lower($1)) > 0))
      ORDER BY p.name, v.name, v.id LIMIT $2 OFFSET $3`,
      [search ?? null, limit + 1, offset, gtin?.padStart(14, '0') ?? null],
    );
    return { items: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null };
  }

  async offers(productId: string, buyerId: string, addressId: string | undefined, limit: number, offset: number) {
    await this.product(productId);
    if (addressId) {
      const address = await this.db.query(
        'SELECT 1 FROM addresses WHERE id = $1 AND organization_id = $2 AND archived_at IS NULL',
        [addressId, buyerId],
      );
      if (!address.rowCount) fail(404, 'ADDRESS_NOT_FOUND');
    }
    const { rows } = await this.db.query<Offer>(
      `${offerSelect()} WHERE p.id = $1 AND ${sellable}
      AND ($2::uuid IS NULL OR EXISTS (SELECT 1 FROM coverage c JOIN addresses d ON d.zone_code = c.zone_code
        WHERE c.supplier_id = f.supplier_id AND d.id = $2 AND d.organization_id = $3 AND d.archived_at IS NULL))
      ORDER BY o.name, v.name, f.id LIMIT $4 OFFSET $5`,
      [productId, addressId ?? null, buyerId, limit + 1, offset],
    );
    return { items: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null };
  }

  async compare(buyerId: string, addressId: string, variantId: string, baseUnits: number) {
    const { rows } = await this.db.query<ComparisonRow>(
      `SELECT candidate.*, statement_timestamp() AS "generatedAt"
      FROM addresses d
      LEFT JOIN LATERAL (
        SELECT offer.*, st.minimum_subtotal_minor AS "minimumSubtotalMinor", c.shipping_minor AS "shippingMinor",
          c.free_shipping_from_minor AS "freeShippingFromMinor", c.delivery_days AS "deliveryDays"
        FROM (${offerSelect()} WHERE f.variant_id = $3 AND o.kind = 'supplier' AND ${sellable}) offer
        JOIN supplier_terms st ON st.supplier_id = offer."supplierId"
        JOIN coverage c ON c.supplier_id = st.supplier_id AND c.zone_code = d.zone_code
        WHERE offer.available
      ) candidate ON true
      WHERE d.id = $1 AND d.organization_id = $2 AND d.archived_at IS NULL`,
      [addressId, buyerId, variantId],
    );
    if (!rows.length) fail(404, 'ADDRESS_NOT_FOUND');

    const options = rows.flatMap((offer) => {
      if (offer.id === null) return [];
      const packs = baseUnits / offer.unitsPerPack;
      if (packs > maxSalePacks) return [];

      try {
        const line = priceLine(offer, packs);
        const totals = priceOrder([line], offer);
        return [
          {
            ...line,
            productName: offer.productName,
            variantName: offer.variantName,
            saleUnit: offer.saleUnit,
            baseUnit: offer.baseUnit,
            baseSize: offer.baseSize,
            supplierId: offer.supplierId,
            supplierName: offer.supplierName,
            deliveryDays: offer.deliveryDays,
            availabilityObservedAt: offer.availabilityObservedAt,
            expiresAt: new Date(offerExpiry(offer)),
            totals,
          },
        ];
      } catch (error) {
        if (ineligiblePrice(error)) return [];
        throw error;
      }
    });
    options.sort(
      (a, b) =>
        a.totals.totalMinor - b.totals.totalMinor ||
        a.deliveryDays - b.deliveryDays ||
        a.offerId.localeCompare(b.offerId),
    );
    return {
      variantId,
      baseUnits,
      generatedAt: rows[0].generatedAt,
      availabilityPromise: 'supplier_confirmation' as const,
      options: options.slice(0, 10),
    };
  }

  async compareBasket(buyerId: string, addressId: string) {
    const { cartRevision, generatedAt, availabilityPromise, options } = await this.eligibleBasketOptions(
      buyerId,
      addressId,
    );
    return { addressId, cartRevision, generatedAt, availabilityPromise, options: options.slice(0, 10) };
  }

  async basketCandidates(buyerId: string, addressId: string) {
    const { rows } = await this.db.query<BasketRow>(
      `WITH wanted AS (
        SELECT l.offer_id, l.packs, f.variant_id, f.sale_unit, f.units_per_pack
        FROM cart_lines l JOIN supplier_offers f ON f.id = l.offer_id
        WHERE l.buyer_id = $2
      )
      SELECT candidate.*, statement_timestamp() AS "generatedAt", d.zone_code AS "zoneCode",
        (SELECT count(*)::int FROM wanted) AS "lineCount",
        COALESCE((SELECT revision FROM carts WHERE buyer_id = $2), 0) AS "cartRevision"
      FROM addresses d
      LEFT JOIN LATERAL (
        SELECT offer.*, a.stock_packs - COALESCE((SELECT sum(h.packs) FROM stock_holds h
         JOIN checkout_quotes q ON q.id=h.quote_id WHERE h.offer_id=offer.id AND h.state='held'
         AND q.buyer_id<>$2 AND q.expires_at>statement_timestamp()),0) AS "remainingPacks", w.offer_id AS "requestedOfferId", w.packs AS "requestedPacks",
          st.minimum_subtotal_minor AS "minimumSubtotalMinor", c.shipping_minor AS "shippingMinor",
          c.free_shipping_from_minor AS "freeShippingFromMinor", c.delivery_days AS "deliveryDays"
        FROM wanted w
        JOIN LATERAL (
          ${offerSelect()}
          WHERE f.variant_id = w.variant_id AND f.sale_unit = w.sale_unit
            AND f.units_per_pack = w.units_per_pack AND o.kind = 'supplier' AND ${sellable}
        ) offer ON offer.available
        JOIN availability_records a ON a.offer_id=offer.id
        JOIN supplier_terms st ON st.supplier_id = offer."supplierId"
        JOIN coverage c ON c.supplier_id = st.supplier_id AND c.zone_code = d.zone_code
      ) candidate ON true
      WHERE d.id = $1 AND d.organization_id = $2 AND d.archived_at IS NULL
      ORDER BY candidate."supplierId", candidate."requestedOfferId", candidate.id`,
      [addressId, buyerId],
    );
    const snapshot = rows[0];
    if (!snapshot) fail(404, 'ADDRESS_NOT_FOUND');
    const { cartRevision, lineCount, generatedAt, zoneCode } = snapshot;
    if (!lineCount) fail(409, 'CART_EMPTY');

    const candidates = rows.flatMap((offer) => {
      if (offer.id === null || (offer.remainingPacks !== null && Number(offer.remainingPacks) < offer.requestedPacks))
        return [];
      try {
        const {
          productId,
          productName,
          variantId,
          variantName,
          baseUnit,
          baseSize,
          saleUnit,
          minimumSubtotalMinor,
          shippingMinor,
          freeShippingFromMinor,
          deliveryDays,
        } = offer;
        return [
          {
            requestedOfferId: offer.requestedOfferId,
            counted: offer.remainingPacks !== null,
            supplierId: offer.supplierId,
            supplierName: offer.supplierName,
            expiresAt: new Date(offerExpiry(offer)),
            terms: { minimumSubtotalMinor, shippingMinor, freeShippingFromMinor, deliveryDays },
            line: {
              ...priceLine(offer, offer.requestedPacks),
              productId,
              productName,
              variantId,
              variantName,
              baseUnit,
              baseSize,
              saleUnit,
            },
          },
        ];
      } catch (error) {
        if (ineligiblePrice(error)) return [];
        throw error;
      }
    });
    return { addressId, cartRevision, generatedAt, zoneCode, lineCount, candidates };
  }

  async eligibleBasketOptions(buyerId: string, addressId: string) {
    const inputs = await this.basketCandidates(buyerId, addressId);
    const { cartRevision, generatedAt, zoneCode, lineCount, candidates } = inputs;
    const suppliers = new Map<string, typeof candidates>();
    for (const candidate of candidates) {
      const group = suppliers.get(candidate.supplierId);
      if (group) group.push(candidate);
      else suppliers.set(candidate.supplierId, [candidate]);
    }
    const options = [...suppliers.values()].flatMap((offers) => {
      if (offers.length !== lineCount || new Set(offers.map((offer) => offer.requestedOfferId)).size !== lineCount)
        return [];
      const { supplierId, supplierName, terms } = offers[0];
      const lines = offers.map((o) => o.line);
      try {
        return [
          {
            supplierId,
            supplierName,
            deliveryDays: terms.deliveryDays,
            lines,
            totals: priceOrder(lines, terms),
            expiresAt: new Date(offers.reduce((earliest, o) => Math.min(earliest, o.expiresAt.getTime()), Infinity)),
          },
        ];
      } catch (error) {
        if (ineligiblePrice(error)) return [];
        throw error;
      }
    });
    options.sort(
      (a, b) =>
        a.totals.totalMinor - b.totals.totalMinor ||
        a.deliveryDays - b.deliveryDays ||
        a.supplierId.localeCompare(b.supplierId),
    );
    return {
      addressId,
      cartRevision,
      generatedAt,
      zoneCode,
      inputs,
      availabilityPromise: 'supplier_confirmation' as const,
      options,
    };
  }

  async supplierOffers(supplierId: string, limit: number, offset: number) {
    const { rows } = await this.db.query<ManagedOffer>(
      `${offerSelect(true)} WHERE f.supplier_id = $1
      ORDER BY p.name, v.name, f.id LIMIT $2 OFFSET $3`,
      [supplierId, limit + 1, offset],
    );
    return { items: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null };
  }

  async activeOffer(connection: Reader, id: string) {
    const {
      rows: [offer],
    } = await connection.query<Offer>(`${offerSelect()} WHERE f.id = $1 AND ${sellable}`, [id]);
    if (!offer) fail(404, 'OFFER_NOT_FOUND');
    return offer;
  }

  async checkoutOffers(connection: PoolClient, ids: string[], supplierId: string) {
    // Read tiers in a new statement after obtaining the offer locks. Supplier updates
    // take the same lock, so the tier snapshot cannot predate a concurrent update.
    await connection.query(
      `SELECT f.id FROM supplier_offers f
      JOIN product_variants v ON v.id = f.variant_id JOIN canonical_products p ON p.id = v.product_id
      JOIN availability_records a ON a.offer_id = f.id
      WHERE f.id = ANY($1::uuid[]) AND f.supplier_id = $2 ORDER BY f.id FOR SHARE OF f, v, p FOR UPDATE OF a`,
      [ids, supplierId],
    );
    const { rows } = await connection.query<Offer>(
      `${offerSelect()}
      WHERE f.id = ANY($1::uuid[]) AND f.supplier_id = $2 AND ${sellable} ORDER BY f.id`,
      [ids, supplierId],
    );
    if (ids.length !== rows.length) fail(409, 'OFFER_CHANGED');
    return rows;
  }

  async updateOffer(actor: Actor, id: string, update: OfferUpdate) {
    const tiers = orderedTiers(update);
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const { rowCount } = await connection.query(
        `UPDATE supplier_offers SET minimum_packs = $3,
        increment_packs = $4, version = version + 1 WHERE id = $1 AND supplier_id = $2`,
        [id, actor.organizationId, update.minimumPacks, update.incrementPacks],
      );
      if (!rowCount) fail(404, 'OFFER_NOT_FOUND');
      await writeOfferTerms(connection, id, tiers, update.available, update.stockPacks);
      await audit(connection, actor, 'offer.updated', id, update);
      const {
        rows: [offer],
      } = await connection.query<Offer>(`${offerSelect()} WHERE f.id = $1 AND f.supplier_id = $2`, [
        id,
        actor.organizationId,
      ]);
      return offer;
    });
  }

  async createOffer(actor: Actor, input: OfferInput) {
    const tiers = orderedTiers(input);
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const supplier = actor.organizationId;
      const variant = await connection.query(
        `SELECT 1 FROM product_variants v JOIN canonical_products p ON p.id = v.product_id
        WHERE v.id = $1 AND p.active AND v.merged_into_id IS NULL FOR SHARE OF v, p`,
        [input.variantId],
      );
      if (!variant.rowCount) fail(404, 'VARIANT_NOT_FOUND');
      const unit = await connection.query('SELECT 1 FROM unit_definitions WHERE code = $1 FOR SHARE', [input.saleUnit]);
      if (!unit.rowCount) fail(422, 'CATALOG_UNIT_UNKNOWN');
      const terms = await connection.query('SELECT 1 FROM supplier_terms WHERE supplier_id = $1 FOR SHARE', [supplier]);
      if (!terms.rowCount) fail(422, 'SUPPLIER_TERMS_REQUIRED');
      const sku = input.supplierSku?.toUpperCase() ?? null;
      await requireAvailableSku(connection, supplier, sku);
      const {
        rows: [created],
      } = await connection.query<{ id: string }>(
        `INSERT INTO supplier_offers (supplier_id, variant_id, sale_unit, units_per_pack, minimum_packs,
          increment_packs, tax_basis_points, tax_included, supplier_sku)
        SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9 WHERE NOT EXISTS (
          SELECT 1 FROM supplier_offers WHERE supplier_id = $1 AND variant_id = $2
          AND sale_unit = $3 AND units_per_pack = $4
        ) RETURNING id`,
        [
          supplier,
          input.variantId,
          input.saleUnit,
          input.unitsPerPack,
          input.minimumPacks,
          input.incrementPacks,
          input.taxBasisPoints,
          input.taxIncluded,
          sku,
        ],
      );
      if (!created) fail(409, 'OFFER_ALREADY_EXISTS');
      await writeOfferTerms(connection, created.id, tiers, input.available, input.stockPacks);
      await audit(connection, actor, 'offer.created', created.id, input);
      return this.managedOffer(connection, supplier, created.id);
    });
  }

  async updateOfferSku(actor: Actor, id: string, input: string | null) {
    const supplier = actor.organizationId;
    const sku = input?.toUpperCase() ?? null;
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const current = await this.managedOffer(connection, supplier, id);
      if (current.supplierSku === sku) return current;
      await requireAvailableSku(connection, supplier, sku, id);
      await connection.query('UPDATE supplier_offers SET supplier_sku = $3 WHERE id = $1 AND supplier_id = $2', [
        id,
        supplier,
        sku,
      ]);
      await audit(connection, actor, 'offer.sku_updated', id, { hasSku: sku !== null });
      return { ...current, supplierSku: sku };
    });
  }

  async setOfferStatus(actor: Actor, id: string, active: boolean) {
    return this.db.tx(async (connection) => {
      await lockOrganization(connection, actor);
      const result = await connection.query(
        `UPDATE supplier_offers SET active = $3, version = version + (active IS DISTINCT FROM $3)::integer
        WHERE id = $1 AND supplier_id = $2`,
        [id, actor.organizationId, active],
      );
      if (!result.rowCount) fail(404, 'OFFER_NOT_FOUND');
      await audit(connection, actor, 'offer.status_changed', id, { active });
      return this.managedOffer(connection, actor.organizationId, id);
    });
  }

  private async managedOffer(connection: PoolClient, supplier: string, id: string) {
    const {
      rows: [offer],
    } = await connection.query<ManagedOffer>(`${offerSelect(true)} WHERE f.id = $1 AND f.supplier_id = $2`, [
      id,
      supplier,
    ]);
    if (!offer) fail(404, 'OFFER_NOT_FOUND');
    return offer;
  }
}
