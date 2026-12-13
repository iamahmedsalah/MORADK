import type { Db } from './db.js';
import { fail } from './errors.js';
import { cartonRequest } from './voice-search.js';

type Reader = Pick<Db, 'query'>;
export type CatalogProduct = { id: string; name: string; category: string; brand: string };
type DiscoveryProduct = CatalogProduct & {
  nameEn: string | null;
  categoryEn: string | null;
  categoryId: string;
  brandId: string;
  image: { url: string; alt: string } | null;
  offer: {
    id: string;
    saleUnit: string;
    unitsPerPack: number;
    minimumPacks: number;
    unitPriceMinor: number;
    taxIncluded: boolean;
  } | null;
};
type Facet = { id: string; name: string; nameEn: string | null };
type Search = {
  search?: string;
  categoryId?: string;
  brandId?: string;
  saleUnit?: string;
  addressId?: string;
  availableOnly?: 'true' | 'false';
  limit: number;
  offset: number;
};

const selectedProduct = `p.id, p.name, p.name_en AS "nameEn", c.name AS category, c.name_en AS "categoryEn",
  c.id AS "categoryId", b.name AS brand, b.id AS "brandId", chosen.offer,
  (SELECT jsonb_build_object('url', i.url, 'alt', i.alt) FROM product_images i
    WHERE i.product_id = p.id AND i.url LIKE 'https://%' ORDER BY i.id LIMIT 1) AS image`;

const eligibleOffer = (
  preferPack = false,
) => `SELECT jsonb_build_object('id', f.id, 'saleUnit', f.sale_unit, 'unitsPerPack', f.units_per_pack,
    'minimumPacks', f.minimum_packs, 'unitPriceMinor', t.unit_price_minor, 'taxIncluded', f.tax_included) AS offer
  FROM product_variants v JOIN supplier_offers f ON f.variant_id = v.id
  JOIN organizations s ON s.id = f.supplier_id AND s.kind = 'supplier' AND s.approval = 'approved'
  JOIN availability_records a ON a.offer_id = f.id AND a.available AND a.expires_at > statement_timestamp()
  JOIN offer_price_tiers t ON t.offer_id = f.id AND t.from_packs = f.minimum_packs
  WHERE v.product_id = p.id AND v.merged_into_id IS NULL AND f.active
    AND (f.valid_until IS NULL OR f.valid_until > statement_timestamp())
    AND ($2::text IS NULL OR EXISTS (SELECT 1 FROM coverage z WHERE z.supplier_id = f.supplier_id AND z.zone_code = $2))
    AND ($3::text IS NULL OR f.sale_unit = $3)
  ORDER BY ${preferPack ? '(f.sale_unit = $10::text) DESC, ' : ''}f.id LIMIT 1`;

// Each branch can use its own trigram index, and normalized keys contain no LIKE wildcards.
function termsFor(column: string, from: string, product: string, filter = '') {
  const key = `catalog_search_key(${column})`;
  const fuzzy = `catalog_fuzzy_key(${column})`;
  return `SELECT q.term, ${product} AS product_id,
    CASE WHEN ${key} = q.key THEN 0 WHEN ${key} LIKE q.key || '%' THEN 1 ELSE 2 END AS bucket,
    similarity(${fuzzy}, q.fuzzy) AS score
  FROM needles q CROSS JOIN ${from}
  WHERE q.key <> '' AND (${key} LIKE q.key || '%' OR (length(q.key) >= 4 AND q.key !~ '^[0-9]+$'
    AND ${fuzzy} % q.fuzzy AND similarity(${fuzzy}, q.fuzzy) >= 0.38)) ${filter}`;
}

const matchSql = `needles AS (SELECT term, catalog_search_key(term) AS key, catalog_fuzzy_key(term) AS fuzzy
  FROM unnest($1::text[]) AS input(term)),
  hits AS (
    ${termsFor('p.name', 'canonical_products p', 'p.id', 'AND p.active')}
    UNION ALL ${termsFor('p.name_en', 'canonical_products p', 'p.id', 'AND p.active')}
    UNION ALL ${termsFor('a.alias', 'product_aliases a', 'a.product_id')}
    UNION ALL ${termsFor('v.name', 'product_variants v', 'v.product_id', 'AND v.merged_into_id IS NULL')}
    UNION ALL ${termsFor('b.name', 'brands b JOIN canonical_products p ON p.brand_id = b.id', 'p.id', 'AND p.active')}
    UNION ALL SELECT q.term, p.id, 0, 1::real
      FROM needles q CROSS JOIN canonical_products p JOIN brands b ON b.id = p.brand_id
      WHERE q.key <> '' AND p.active AND q.key IN (catalog_search_key(p.name || ' ' || b.name),
        catalog_search_key(b.name || ' ' || p.name))
    UNION ALL SELECT q.term, v.product_id, 0, 1::real
      FROM needles q JOIN product_variants v ON lpad(v.gtin, 14, '0') = lpad(q.key, 14, '0')
      WHERE q.key ~ '^[0-9]{8}$|^[0-9]{12,14}$' AND v.gtin ~ '^[0-9]{8}$|^[0-9]{12,14}$'
        AND v.merged_into_id IS NULL
  ), matches AS (
    SELECT DISTINCT ON (term, product_id) term, product_id, bucket, score
    FROM hits ORDER BY term, product_id, bucket, score DESC
  )`;

async function buyerZone(db: Reader, buyerId: string, addressId?: string) {
  if (!addressId) return null;
  const { rows } = await db.query<{ zone_code: string }>(
    `SELECT zone_code FROM addresses WHERE id = $1 AND organization_id = $2 AND archived_at IS NULL`,
    [addressId, buyerId],
  );
  if (!rows[0]) fail(404, 'ADDRESS_NOT_FOUND');
  return rows[0].zone_code;
}

export async function searchCatalog(db: Reader, buyerId: string, filter: Search) {
  const carton = filter.search ? cartonRequest(filter.search) : undefined;
  const zone = await buyerZone(db, buyerId, filter.addressId);
  const { rows } = await db.query<DiscoveryProduct>(
    `WITH ${matchSql}
    SELECT ${selectedProduct}
    FROM canonical_products p JOIN categories c ON c.id = p.category_id JOIN brands b ON b.id = p.brand_id
    LEFT JOIN matches m ON m.product_id = p.id
    LEFT JOIN LATERAL (${eligibleOffer(true)}) chosen ON true
    WHERE p.active AND ($4::boolean OR m.product_id IS NOT NULL)
      AND ($5::uuid IS NULL OR c.id = $5) AND ($6::uuid IS NULL OR b.id = $6)
      AND (NOT $7::boolean OR chosen.offer IS NOT NULL)
    ORDER BY m.bucket, m.score DESC, p.name, p.id LIMIT $8 OFFSET $9`,
    [
      filter.search ? [carton?.term ?? filter.search] : [],
      zone,
      filter.saleUnit ?? null,
      !filter.search,
      filter.categoryId ?? null,
      filter.brandId ?? null,
      filter.availableOnly === 'true' || !!filter.saleUnit,
      filter.limit + 1,
      filter.offset,
      carton?.unit ?? null,
    ],
  );
  return {
    items: rows.slice(0, filter.limit),
    nextOffset: rows.length > filter.limit ? filter.offset + filter.limit : null,
  };
}

export async function catalogSuggestions(db: Reader, buyerId: string, search?: string, addressId?: string) {
  const [categories, brands, products] = await Promise.all([
    db.query<Facet>(`SELECT c.id, c.name, c.name_en AS "nameEn" FROM categories c
      WHERE EXISTS (SELECT 1 FROM canonical_products p WHERE p.category_id = c.id AND p.active) ORDER BY c.name, c.id`),
    db.query<Facet>(`SELECT b.id, b.name, NULL AS "nameEn" FROM brands b
      WHERE EXISTS (SELECT 1 FROM canonical_products p WHERE p.brand_id = b.id AND p.active) ORDER BY b.name, b.id`),
    search ? searchCatalog(db, buyerId, { search, addressId, limit: 6, offset: 0 }) : undefined,
  ]);
  return { categories: categories.rows, brands: brands.rows, suggestions: products?.items ?? [] };
}

export function approximateVoiceMatches(db: Reader, terms: string[], limit: number) {
  return db.query<CatalogProduct & { term: string }>(
    `WITH ${matchSql}, candidates AS (
      SELECT m.term, p.id, p.name, c.name AS category, b.name AS brand,
        row_number() OVER (PARTITION BY m.term ORDER BY m.bucket, m.score DESC, p.name, p.id) AS position
      FROM matches m JOIN canonical_products p ON p.id = m.product_id AND p.active
      JOIN categories c ON c.id = p.category_id JOIN brands b ON b.id = p.brand_id
      WHERE length(catalog_search_key(m.term)) >= 4
    ) SELECT term, id, name, category, brand FROM candidates WHERE position <= $2 ORDER BY term, position`,
    [terms, limit],
  );
}

export async function recommendProducts(db: Reader, buyerId: string, addressId: string, productId?: string) {
  const zone = await buyerZone(db, buyerId, addressId);
  const { rows } = await db.query<DiscoveryProduct & { reason: 'featured' | 'reorder' | 'similar' | 'complementary' }>(
    `WITH anchor AS (SELECT category_id FROM canonical_products WHERE id = $4 AND active),
    previous AS (
      SELECT v.product_id, MAX(o.created_at) AS purchased_at
      FROM orders o JOIN order_lines l ON l.order_id = o.id JOIN supplier_offers f ON f.id = l.offer_id
      JOIN product_variants v ON v.id = f.variant_id
      WHERE o.buyer_id = $1 AND o.state = 'delivered' AND o.fulfillment_state = 'delivered'
        AND o.created_at >= statement_timestamp() - interval '180 days' AND $4::uuid IS NULL GROUP BY v.product_id
    ), eligible AS (
      SELECT ${selectedProduct}, previous.purchased_at,
        CASE WHEN p.category_id = anchor.category_id THEN 'similar' WHEN anchor.category_id IS NOT NULL THEN 'complementary'
          WHEN previous.purchased_at IS NOT NULL THEN 'reorder' ELSE 'featured' END AS reason,
        row_number() OVER (PARTITION BY c.id ORDER BY p.name, p.id) AS position
      FROM canonical_products p JOIN categories c ON c.id = p.category_id JOIN brands b ON b.id = p.brand_id
      JOIN LATERAL (${eligibleOffer()}) chosen ON true
      LEFT JOIN previous ON previous.product_id = p.id LEFT JOIN anchor ON true
      WHERE p.active AND ($4::uuid IS NULL OR (p.id <> $4 AND (p.category_id = anchor.category_id OR EXISTS (
        SELECT 1 FROM catalog_complements x WHERE x.category_id = anchor.category_id AND x.related_category_id = p.category_id
      ))))
    ) SELECT id, name, "nameEn", category, "categoryEn", "categoryId", brand, "brandId", offer, image, reason
      FROM eligible ORDER BY purchased_at DESC NULLS LAST, position, name, id LIMIT 8`,
    [buyerId, zone, null, productId ?? null],
  );
  return { version: 'catalog-v1' as const, items: rows };
}
