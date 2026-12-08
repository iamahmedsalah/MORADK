ALTER TABLE organizations
  ADD COLUMN contact_email text,
  ADD COLUMN contact_phone text;

ALTER TABLE addresses
  ADD COLUMN is_default boolean NOT NULL DEFAULT false,
  ADD COLUMN archived_at timestamptz,
  ADD CONSTRAINT archived_address_cannot_be_default CHECK (archived_at IS NULL OR NOT is_default);

UPDATE addresses SET is_default = true
WHERE id IN (SELECT DISTINCT ON (organization_id) id FROM addresses ORDER BY organization_id, label, id);

CREATE UNIQUE INDEX addresses_one_default_per_organization ON addresses (organization_id) WHERE is_default;
