CREATE TABLE recommendation_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id uuid NOT NULL,
  address_id uuid NOT NULL,
  delivery_zone_code text NOT NULL REFERENCES delivery_zones (code),
  cart_revision integer NOT NULL CHECK (cart_revision >= 0),
  generated_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (expires_at > generated_at),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  selected_strategy text CHECK (selected_strategy IN ('lowest_total_cost', 'fastest', 'balanced', 'best_combination')),
  selected_at timestamptz CHECK (selected_at >= generated_at AND selected_at < expires_at),
  CHECK ((selected_strategy IS NULL) = (selected_at IS NULL)),
  FOREIGN KEY (address_id, buyer_id) REFERENCES addresses (id, organization_id)
);

CREATE INDEX recommendation_snapshots_expiry ON recommendation_snapshots (expires_at, id);
