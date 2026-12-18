ALTER TABLE studio_connector
  ADD COLUMN manual jsonb CHECK (manual IS NULL OR (jsonb_typeof(manual)='object' AND octet_length(manual::text)<16000)),
  ADD COLUMN sealed_credential text,
  ADD COLUMN discovered jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(discovered)='array'),
  ADD CONSTRAINT manual_mcp_binding CHECK (
    (manual IS NULL AND sealed_credential IS NULL) OR
    (manual IS NOT NULL AND profile='manual-url' AND (manual->>'auth'='none')=(sealed_credential IS NULL))
  );
