CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE canonical_products ADD COLUMN name_en text;
ALTER TABLE categories ADD COLUMN name_en text;

CREATE FUNCTION catalog_search_key(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT trim(regexp_replace(regexp_replace(translate(lower(normalize(value)),
    'أإآٱى٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', 'ااااي01234567890123456789'),
    '[ـؐ-ًؚ-ٰٟ]', '', 'g'), '[^[:alnum:]ء-ي]+', ' ', 'g'));
$$;

-- An ASCII key keeps Arabic trigrams usable even on a database initialized with LC_CTYPE=C.
CREATE FUNCTION catalog_fuzzy_key(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN translate(catalog_search_key(value), 'ابتثجحخدذرزسشصضطظعغفقكلمنهويءؤئة', 'abtvjhxd0rzs1c2345gfqklmnewy6789');

CREATE INDEX catalog_product_name_trgm ON canonical_products USING gin (catalog_fuzzy_key(name) gin_trgm_ops);
CREATE INDEX catalog_product_name_en_trgm ON canonical_products USING gin (catalog_fuzzy_key(name_en) gin_trgm_ops);
CREATE INDEX catalog_alias_trgm ON product_aliases USING gin (catalog_fuzzy_key(alias) gin_trgm_ops);
CREATE INDEX catalog_variant_name_trgm ON product_variants USING gin (catalog_fuzzy_key(name) gin_trgm_ops);
CREATE INDEX catalog_brand_name_trgm ON brands USING gin (catalog_fuzzy_key(name) gin_trgm_ops);
CREATE INDEX catalog_product_name_prefix ON canonical_products (catalog_search_key(name) text_pattern_ops);
CREATE INDEX catalog_product_name_en_prefix ON canonical_products (catalog_search_key(name_en) text_pattern_ops);
CREATE INDEX catalog_alias_prefix ON product_aliases (catalog_search_key(alias) text_pattern_ops);
CREATE INDEX catalog_variant_name_prefix ON product_variants (catalog_search_key(name) text_pattern_ops);
CREATE INDEX catalog_brand_name_prefix ON brands (catalog_search_key(name) text_pattern_ops);
CREATE INDEX catalog_product_category ON canonical_products (category_id, id) WHERE active;
CREATE INDEX catalog_product_brand ON canonical_products (brand_id, id) WHERE active;
CREATE INDEX catalog_variant_product ON product_variants (product_id, id) WHERE merged_into_id IS NULL;
CREATE INDEX catalog_offer_variant ON supplier_offers (variant_id, id) WHERE active;

CREATE TABLE catalog_complements (
  category_id uuid NOT NULL REFERENCES categories,
  related_category_id uuid NOT NULL REFERENCES categories,
  PRIMARY KEY (category_id, related_category_id),
  CHECK (category_id <> related_category_id)
);

INSERT INTO catalog_complements (category_id, related_category_id)
SELECT c.id, r.id
FROM (VALUES ('أرز وحبوب', 'زيوت'), ('زيوت', 'أرز وحبوب'),
  ('مكرونة ودقيق', 'معلبات'), ('معلبات', 'مكرونة ودقيق'),
  ('مشروبات باردة', 'وجبات خفيفة'), ('مشروبات ساخنة', 'وجبات خفيفة'), ('وجبات خفيفة', 'مشروبات باردة'))
  AS pair(category, related)
JOIN categories c ON c.name = pair.category JOIN categories r ON r.name = pair.related;
