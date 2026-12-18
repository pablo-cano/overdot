ALTER TABLE agent ADD COLUMN appearance jsonb;

ALTER TABLE agent ADD CONSTRAINT agent_appearance_object CHECK (
  appearance IS NULL OR (jsonb_typeof(appearance) = 'object' AND octet_length(appearance::text) <= 4096)
);
