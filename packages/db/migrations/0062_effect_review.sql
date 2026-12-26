ALTER TABLE mcp_effect ADD COLUMN reconciled_by text;
UPDATE mcp_effect SET reconciled_by = actor WHERE reconciled_at IS NOT NULL;
