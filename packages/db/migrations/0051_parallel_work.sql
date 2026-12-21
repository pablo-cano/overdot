CREATE TABLE parallel_work (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
  objective text NOT NULL,
  tasks uuid[] NOT NULL CHECK (cardinality(tasks) BETWEEN 2 AND 4),
  created_at timestamptz NOT NULL DEFAULT now(),
  review text,
  reviewed_at timestamptz,
  CHECK ((review IS NULL) = (reviewed_at IS NULL))
);
CREATE INDEX parallel_recent ON parallel_work(owner_id,created_at DESC);
