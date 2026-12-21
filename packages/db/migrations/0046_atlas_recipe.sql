ALTER TABLE atlas_run ADD COLUMN recipe jsonb;
CREATE INDEX atlas_approved ON atlas_run(owner_id,version DESC) WHERE recipe IS NOT NULL;
