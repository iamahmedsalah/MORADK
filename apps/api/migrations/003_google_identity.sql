ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

CREATE TABLE google_identities (
  subject text PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE REFERENCES users ON DELETE CASCADE,
  email text NOT NULL,
  linked_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE sessions ADD COLUMN google_subject text REFERENCES google_identities(subject) ON DELETE CASCADE;
CREATE INDEX sessions_google_subject_idx ON sessions (google_subject) WHERE google_subject IS NOT NULL;

CREATE TABLE google_challenges (
  nonce_hash text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE INDEX google_challenges_expiry_idx ON google_challenges (expires_at);

CREATE TABLE google_proofs (
  proof_hash text PRIMARY KEY,
  subject text NOT NULL,
  email text NOT NULL,
  name text NOT NULL,
  authoritative_email boolean NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX google_proofs_expiry_idx ON google_proofs (expires_at);
