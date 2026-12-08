CREATE TABLE buyer_registration_codes (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  code_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  resend_at timestamptz NOT NULL,
  available_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  delivered_at timestamptz
);

CREATE INDEX buyer_registration_delivery ON buyer_registration_codes (available_at, id) WHERE delivered_at IS NULL;
CREATE INDEX buyer_registration_expiration ON buyer_registration_codes (expires_at);
