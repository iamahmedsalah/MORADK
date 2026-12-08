ALTER TABLE product_variants
  ADD COLUMN merged_into_id uuid REFERENCES product_variants,
  ADD CONSTRAINT variant_cannot_merge_into_itself CHECK (merged_into_id <> id);

CREATE INDEX product_variants_normalized_gtin ON product_variants (lpad(gtin, 14, '0'))
  WHERE gtin ~ '^[0-9]{8}$|^[0-9]{12,14}$';
CREATE INDEX product_variants_merged_into ON product_variants (merged_into_id) WHERE merged_into_id IS NOT NULL;

ALTER TABLE supplier_offers
  ADD COLUMN supplier_sku text,
  ADD CONSTRAINT supplier_offer_sku_format CHECK (supplier_sku ~ '^[A-Z0-9][A-Z0-9._/-]{0,63}$'),
  ADD CONSTRAINT supplier_offer_sku_unique UNIQUE (supplier_id, supplier_sku);
