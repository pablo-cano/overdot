CREATE TABLE voice_session (
  id uuid PRIMARY KEY,
  conversation_id uuid NOT NULL,
  owner_id text NOT NULL,
  initiator_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  model text NOT NULL CHECK(model IN ('gpt-realtime-2.1-mini','gpt-realtime-2.1')),
  locale conversation_locale NOT NULL,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  finished_at timestamptz,
  responses integer NOT NULL DEFAULT 0 CHECK(responses BETWEEN 0 AND 3),
  last_saved integer NOT NULL DEFAULT 0 CHECK(last_saved BETWEEN 0 AND responses),
  CONSTRAINT voice_scope_fk FOREIGN KEY(owner_id,conversation_id) REFERENCES conversation(owner_id,id) ON DELETE CASCADE,
  CHECK(expires_at > started_at AND expires_at <= started_at + interval '76 seconds'),
  CHECK(finished_at IS NULL OR finished_at>=started_at)
);
CREATE INDEX voice_session_owner_recent_idx ON voice_session(owner_id,started_at DESC);
CREATE INDEX voice_session_open_idx ON voice_session(expires_at,conversation_id) WHERE finished_at IS NULL;
ALTER TABLE conversation_turn ADD COLUMN voice_session_id uuid REFERENCES voice_session(id) ON DELETE SET NULL;
ALTER TABLE conversation_turn ADD CONSTRAINT voice_turn_shape CHECK (voice_session_id IS NULL OR (state='completed' AND provider='openai' AND model IS NOT NULL AND model IN ('gpt-realtime-2.1-mini','gpt-realtime-2.1') AND model_requests=1 AND NOT search_web AND attachment_ids='[]'::jsonb AND document_format IS NULL));
CREATE INDEX conversation_title_search_idx ON conversation USING gin(to_tsvector('simple'::regconfig,title));
CREATE INDEX conversation_turn_search_idx ON conversation_turn USING gin(to_tsvector('simple'::regconfig,prompt || ' ' || reply));
