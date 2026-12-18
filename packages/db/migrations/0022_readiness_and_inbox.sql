CREATE TABLE service_observation (
  service text PRIMARY KEY CHECK(service IN ('openai','anthropic','google','xai','brave','github','mcp','postgresql','stripe','storage','voice','execution','notifications')),
  state text NOT NULL CHECK(state IN ('off','needsConfiguration','configured','local','fixture','blocked')),
  credential text NOT NULL CHECK(credential IN ('present','missing','notRequired','notObserved')),
  detail text NOT NULL CHECK(detail IN ('none','noCredential','disabledHere')),
  observed_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TABLE notice_settings (
  actor_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  completed boolean NOT NULL,
  failed boolean NOT NULL,
  approval boolean NOT NULL,
  coding boolean NOT NULL,
  automation boolean NOT NULL
);
ALTER TABLE task ADD COLUMN research_knowledge_id uuid REFERENCES knowledge_entry(id) ON DELETE SET NULL;
CREATE INDEX workspace_notice_events_idx ON task_event(task_id,created_at DESC,id DESC) WHERE kind IN ('completed','failed','execution_expired','approval_requested');
