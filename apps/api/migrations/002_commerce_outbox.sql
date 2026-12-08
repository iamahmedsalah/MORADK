CREATE TABLE carts (
  buyer_id uuid PRIMARY KEY REFERENCES organizations,
  supplier_id uuid REFERENCES supplier_terms,
  revision integer NOT NULL DEFAULT 0,
  UNIQUE (buyer_id, supplier_id)
);
CREATE TABLE cart_lines (
  buyer_id uuid NOT NULL,
  supplier_id uuid NOT NULL,
  offer_id uuid NOT NULL,
  packs integer NOT NULL CHECK (packs BETWEEN 1 AND 10000),
  PRIMARY KEY (buyer_id, offer_id),
  FOREIGN KEY (buyer_id, supplier_id) REFERENCES carts (buyer_id, supplier_id),
  FOREIGN KEY (offer_id, supplier_id) REFERENCES supplier_offers (id, supplier_id)
);
CREATE TABLE checkout_quotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id uuid NOT NULL REFERENCES organizations,
  supplier_id uuid NOT NULL REFERENCES supplier_terms,
  address_id uuid NOT NULL,
  cart_revision integer NOT NULL,
  snapshot jsonb NOT NULL,
  fingerprint text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (address_id, buyer_id) REFERENCES addresses (id, organization_id),
  UNIQUE (id, buyer_id, supplier_id)
);
CREATE TYPE order_state AS ENUM ('placed', 'accepted', 'preparing', 'dispatched', 'delivered', 'rejected', 'cancelled');
CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id uuid NOT NULL UNIQUE,
  buyer_id uuid NOT NULL REFERENCES organizations,
  supplier_id uuid NOT NULL REFERENCES supplier_terms,
  state order_state NOT NULL DEFAULT 'placed',
  fulfillment_state text NOT NULL DEFAULT 'pending' CHECK (fulfillment_state IN ('pending','preparing','dispatched','delivered','cancelled')),
  payment_state text NOT NULL DEFAULT 'unpaid' CHECK (payment_state = 'unpaid'),
  payment_method text NOT NULL DEFAULT 'cod' CHECK (payment_method = 'cod'),
  currency text NOT NULL DEFAULT 'EGP' CHECK (currency = 'EGP'),
  total_minor bigint NOT NULL CHECK (total_minor BETWEEN 1 AND 9007199254740991),
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (quote_id, buyer_id, supplier_id) REFERENCES checkout_quotes (id, buyer_id, supplier_id)
);
CREATE TABLE order_lines (
  order_id uuid NOT NULL REFERENCES orders,
  offer_id uuid NOT NULL REFERENCES supplier_offers,
  snapshot jsonb NOT NULL,
  PRIMARY KEY (order_id, offer_id)
);
CREATE TABLE order_status_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id uuid NOT NULL REFERENCES orders,
  state order_state NOT NULL,
  actor_id uuid NOT NULL REFERENCES users,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX orders_buyer_created ON orders (buyer_id, created_at DESC, id DESC);
CREATE INDEX orders_supplier_created ON orders (supplier_id, created_at DESC, id DESC);
CREATE TABLE idempotency_results (
  buyer_id uuid NOT NULL REFERENCES organizations,
  actor_id uuid NOT NULL REFERENCES users,
  operation text NOT NULL,
  key text NOT NULL,
  fingerprint text NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (buyer_id, actor_id, operation, key)
);
CREATE TABLE outbox_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  order_id uuid NOT NULL REFERENCES orders,
  recipient_id uuid NOT NULL REFERENCES organizations,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','leased','completed','dead')),
  attempts integer NOT NULL DEFAULT 0,
  attempt_limit integer NOT NULL DEFAULT 5 CHECK (attempt_limit >= 1),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  lease_token uuid,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CHECK ((status = 'leased' AND lease_until IS NOT NULL AND lease_token IS NOT NULL)
    OR (status <> 'leased' AND lease_until IS NULL AND lease_token IS NULL))
);
CREATE INDEX outbox_claim ON outbox_events (available_at, created_at) WHERE status IN ('pending','leased');
CREATE TABLE outbox_attempts (
  event_id uuid NOT NULL REFERENCES outbox_events,
  attempt integer NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  result text CHECK (result IN ('completed','failed','lease_expired')),
  error_code text,
  PRIMARY KEY (event_id, attempt)
);
CREATE TABLE notifications (
  event_id uuid PRIMARY KEY REFERENCES outbox_events,
  recipient_id uuid NOT NULL REFERENCES organizations,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
