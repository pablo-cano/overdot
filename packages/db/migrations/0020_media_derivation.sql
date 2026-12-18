ALTER TABLE artifact DROP CONSTRAINT artifact_contract;
ALTER TABLE artifact ADD CONSTRAINT artifact_contract CHECK (
  sha256 ~ '^[0-9a-f]{64}$' AND bytes BETWEEN 1 AND 4194304 AND char_length(filename) BETWEEN 3 AND 120 AND
  format IN ('text','markdown','json','csv','pdf','docx','xlsx','pptx','png','jpeg','wav') AND state IN ('staging','ready','removed') AND (purged_at IS NULL OR state='removed') AND
  ((origin='upload' AND task_id IS NULL AND turn_id IS NULL AND (project_id IS NOT NULL OR conversation_id IS NOT NULL)) OR
    (origin='generated' AND format IN ('pdf','docx','xlsx','pptx') AND ((task_id IS NULL)<>(turn_id IS NULL))))
);
ALTER TABLE artifact_pdf_page ADD COLUMN ocr_language text CHECK(ocr_language IN ('en','es'));
CREATE TABLE artifact_extraction (
  artifact_id uuid PRIMARY KEY REFERENCES artifact(id) ON DELETE cascade,
  initiator_id text REFERENCES "user"(id) ON DELETE cascade,
  kind text NOT NULL CHECK(kind IN ('ocr','transcribe')),
  language text NOT NULL CHECK(language IN ('en','es')),
  state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','running','completed','noText','failed','cancelled')),
  attempt integer NOT NULL DEFAULT 0 CHECK(attempt BETWEEN 0 AND 2),
  dispatched_at timestamptz,
  requested_at timestamptz NOT NULL DEFAULT now(),
  lease_until timestamptz,
  failure text CHECK(failure IN ('rejected','unavailable','interrupted','scopeRevoked','executionBudget')),
  CHECK((state='running')=(lease_until IS NOT NULL) AND (state='failed')=(failure IS NOT NULL))
);
CREATE INDEX artifact_extraction_queue_idx ON artifact_extraction(state,requested_at,artifact_id) WHERE state IN ('queued','running');
