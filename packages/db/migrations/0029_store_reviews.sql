CREATE TABLE studio_submission (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  series uuid NOT NULL,
  revision integer NOT NULL,
  submitted_by text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  listing jsonb NOT NULL CHECK (jsonb_typeof(listing)='object' AND octet_length(listing::text) < 12000),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','approved','returned','withdrawn')),
  reviewed_by text,
  reviewed_at timestamptz,
  note text,
  removed_by text,
  removed_at timestamptz,
  FOREIGN KEY (owner_id,series,revision) REFERENCES studio_release(owner_id,series,revision) ON DELETE CASCADE,
  CHECK (reviewed_by IS DISTINCT FROM submitted_by),
  CHECK ((reviewed_by IS NULL) = (reviewed_at IS NULL)),
  CHECK ((removed_at IS NOT NULL) = (state='withdrawn') AND (removed_at IS NULL) = (removed_by IS NULL)),
  CHECK (state NOT IN ('approved','returned') OR reviewed_by IS NOT NULL),
  CHECK (state <> 'returned' OR length(btrim(coalesce(note,''))) > 0)
);
CREATE UNIQUE INDEX studio_single_public_version ON studio_submission(owner_id,series,state) WHERE state IN ('pending','approved');
CREATE INDEX studio_submission_queue ON studio_submission(state,submitted_at);
CREATE INDEX studio_submission_owner ON studio_submission(owner_id,series,revision,submitted_at DESC);

CREATE TABLE studio_reviewer (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  granted_by text NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_by text,
  revoked_at timestamptz,
  CHECK (account_id <> granted_by AND (revoked_at IS NULL) = (revoked_by IS NULL))
);
CREATE UNIQUE INDEX studio_active_reviewer ON studio_reviewer(account_id) WHERE revoked_at IS NULL;
