CREATE TABLE community_home (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision integer NOT NULL CHECK (revision > 0),
  content jsonb NOT NULL CHECK (jsonb_typeof(content) = 'object')
);

CREATE TABLE password_recovery (
  user_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  digest text UNIQUE,
  binding text,
  expires_at timestamptz,
  failures integer NOT NULL DEFAULT 0 CHECK (failures >= 0),
  window_start timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(digest, binding, expires_at) IN (0, 3))
);
