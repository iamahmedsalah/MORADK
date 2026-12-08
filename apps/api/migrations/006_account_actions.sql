ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ADD COLUMN deleted_at timestamptz;
ALTER TABLE users ADD CONSTRAINT active_user_requires_email CHECK (NOT active OR email IS NOT NULL);
ALTER TABLE users ADD CONSTRAINT deleted_user_has_no_credentials
  CHECK (deleted_at IS NULL OR (NOT active AND email IS NULL AND password_hash IS NULL));

CREATE TYPE account_action AS ENUM ('reset_password', 'delete_account');

CREATE TABLE account_actions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  purpose account_action NOT NULL,
  code_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  available_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  delivered_at timestamptz,
  UNIQUE (user_id, purpose)
);

CREATE INDEX account_actions_delivery ON account_actions (available_at, id) WHERE delivered_at IS NULL;
CREATE INDEX account_actions_expiration ON account_actions (expires_at);
