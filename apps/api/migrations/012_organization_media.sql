CREATE TABLE organization_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES users(id),
  kind text NOT NULL CHECK (kind IN ('document', 'product', 'avatar')),
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 2097152),
  is_primary boolean NOT NULL DEFAULT false,
  data bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX organization_media_org_kind_idx
  ON organization_media (organization_id, kind, is_primary DESC, created_at DESC);

CREATE UNIQUE INDEX organization_media_primary_idx
  ON organization_media (organization_id, kind)
  WHERE is_primary = true;
