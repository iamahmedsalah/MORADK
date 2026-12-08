CREATE TYPE organization_kind AS ENUM ('buyer', 'supplier', 'admin');
CREATE TYPE approval_state AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE member_role AS ENUM ('buyer_staff', 'supplier_staff', 'platform_admin');

CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  kind organization_kind NOT NULL,
  approval approval_state NOT NULL DEFAULT 'pending',
  CHECK (kind <> 'admin' OR approval = 'approved')
);
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  name text NOT NULL,
  password_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE memberships (
  user_id uuid NOT NULL REFERENCES users,
  organization_id uuid NOT NULL REFERENCES organizations,
  role member_role NOT NULL,
  PRIMARY KEY (user_id, organization_id)
);
CREATE TABLE business_approvals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organizations,
  state approval_state NOT NULL,
  reason text NOT NULL,
  reviewer_id uuid REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  access_hash text NOT NULL UNIQUE,
  refresh_hash text NOT NULL UNIQUE,
  access_expires_at timestamptz NOT NULL,
  refresh_expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  FOREIGN KEY (user_id, organization_id) REFERENCES memberships ON DELETE CASCADE
);
CREATE TABLE login_limits (
  key text PRIMARY KEY,
  attempts integer NOT NULL CHECK (attempts > 0),
  reset_at timestamptz NOT NULL
);
CREATE TABLE audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES users,
  organization_id uuid NOT NULL REFERENCES organizations,
  action text NOT NULL,
  subject_id uuid NOT NULL,
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE delivery_zones (code text PRIMARY KEY, name text NOT NULL);
CREATE TABLE addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations,
  zone_code text NOT NULL REFERENCES delivery_zones,
  label text NOT NULL,
  details text NOT NULL,
  UNIQUE (id, organization_id)
);
CREATE TABLE categories (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE);
CREATE TABLE brands (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE);
CREATE TABLE canonical_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES categories,
  brand_id uuid NOT NULL REFERENCES brands,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true
);
CREATE TABLE product_aliases (
  product_id uuid NOT NULL REFERENCES canonical_products,
  alias text NOT NULL,
  PRIMARY KEY (product_id, alias)
);
CREATE TABLE unit_definitions (code text PRIMARY KEY, name text NOT NULL);
CREATE TABLE product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES canonical_products,
  name text NOT NULL,
  base_unit text NOT NULL REFERENCES unit_definitions,
  base_size numeric(12,3) NOT NULL CHECK (base_size > 0),
  gtin text UNIQUE
);
CREATE TABLE product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES canonical_products,
  url text NOT NULL,
  alt text NOT NULL
);
CREATE TABLE supplier_terms (
  supplier_id uuid PRIMARY KEY REFERENCES organizations,
  minimum_subtotal_minor integer NOT NULL CHECK (minimum_subtotal_minor >= 0)
);
CREATE TABLE coverage (
  supplier_id uuid NOT NULL REFERENCES supplier_terms,
  zone_code text NOT NULL REFERENCES delivery_zones,
  shipping_minor integer NOT NULL CHECK (shipping_minor >= 0),
  free_shipping_from_minor integer CHECK (free_shipping_from_minor >= 0),
  delivery_days integer NOT NULL CHECK (delivery_days BETWEEN 1 AND 60),
  PRIMARY KEY (supplier_id, zone_code)
);
CREATE TABLE supplier_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_id uuid NOT NULL REFERENCES supplier_terms,
  variant_id uuid NOT NULL REFERENCES product_variants,
  sale_unit text NOT NULL REFERENCES unit_definitions,
  units_per_pack integer NOT NULL CHECK (units_per_pack BETWEEN 1 AND 10000),
  minimum_packs integer NOT NULL CHECK (minimum_packs BETWEEN 1 AND 10000),
  increment_packs integer NOT NULL CHECK (increment_packs BETWEEN 1 AND 10000),
  tax_basis_points integer NOT NULL CHECK (tax_basis_points BETWEEN 0 AND 10000),
  tax_included boolean NOT NULL,
  active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  valid_until timestamptz,
  UNIQUE (id, supplier_id)
);
CREATE TABLE offer_price_tiers (
  offer_id uuid NOT NULL REFERENCES supplier_offers ON DELETE CASCADE,
  from_packs integer NOT NULL CHECK (from_packs BETWEEN 1 AND 10000),
  unit_price_minor integer NOT NULL CHECK (unit_price_minor > 0),
  PRIMARY KEY (offer_id, from_packs)
);
CREATE TABLE availability_records (
  offer_id uuid PRIMARY KEY REFERENCES supplier_offers ON DELETE CASCADE,
  available boolean NOT NULL,
  observed_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CHECK (expires_at > observed_at)
);
CREATE INDEX supplier_offers_variant ON supplier_offers (variant_id, supplier_id);
