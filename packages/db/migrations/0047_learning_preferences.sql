CREATE TABLE learning_preference (
  owner_id text PRIMARY KEY REFERENCES workspace(owner_id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false
);
