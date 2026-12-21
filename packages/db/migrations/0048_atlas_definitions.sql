ALTER TABLE atlas_run ADD COLUMN definition jsonb;
CREATE INDEX atlas_series ON atlas_run(owner_id,project_id,version DESC);
