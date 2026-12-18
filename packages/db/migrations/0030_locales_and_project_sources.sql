ALTER TYPE conversation_locale ADD VALUE 'it';
ALTER TYPE conversation_locale ADD VALUE 'fr';
ALTER TYPE conversation_locale ADD VALUE 'de';
ALTER TYPE conversation_locale ADD VALUE 'ko';
ALTER TABLE artifact_pdf_page DROP CONSTRAINT artifact_pdf_page_ocr_language_check,
  ADD CONSTRAINT artifact_pdf_page_ocr_language_check CHECK (ocr_language IN ('en','es','it','fr','de','ko'));
ALTER TABLE artifact_extraction DROP CONSTRAINT artifact_extraction_language_check,
  ADD CONSTRAINT artifact_extraction_language_check CHECK (language IN ('en','es','it','fr','de','ko'));

CREATE TABLE project_repository_access (
  owner_id text NOT NULL,
  project_id uuid NOT NULL,
  agent_id uuid NOT NULL,
  repository_id uuid NOT NULL,
  provider text NOT NULL,
  grant_id uuid NOT NULL DEFAULT gen_random_uuid(),
  paths jsonb NOT NULL CHECK (jsonb_typeof(paths)='array' AND jsonb_array_length(paths) BETWEEN 1 AND 4),
  granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(owner_id, project_id, agent_id),
  FOREIGN KEY(owner_id, project_id, agent_id) REFERENCES project_agent(owner_id, project_id, agent_id) ON DELETE CASCADE,
  FOREIGN KEY(owner_id, repository_id) REFERENCES coding_repository(owner_id, id) ON DELETE CASCADE
);
