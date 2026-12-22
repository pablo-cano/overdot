ALTER TABLE artifact ADD COLUMN upload_request_id uuid;
CREATE UNIQUE INDEX artifact_upload_request_idx ON artifact(owner_id, upload_request_id) WHERE upload_request_id IS NOT NULL;
