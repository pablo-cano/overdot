CREATE TABLE account_view (
  actor_id text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  simple boolean NOT NULL
);
INSERT INTO account_view (actor_id, simple) SELECT id, false FROM "user";

CREATE TABLE conversation_start (
  owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
  actor_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  fingerprint text NOT NULL,
  conversation_id uuid NOT NULL,
  PRIMARY KEY (owner_id, actor_id, request_id),
  FOREIGN KEY (owner_id, conversation_id) REFERENCES conversation(owner_id, id) ON DELETE CASCADE
);

CREATE INDEX conversation_dot_recent ON conversation(owner_id,agent_id,updated_at DESC,id DESC);

CREATE UNLOGGED TABLE dot_dictation (
  id uuid PRIMARY KEY,
  owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
  actor_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  language text NOT NULL,
  audio bytea CHECK (octet_length(audio) BETWEEN 46 AND 640044),
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','running','done','failed')),
  transcript text,
  expires_at timestamptz NOT NULL DEFAULT clock_timestamp() + interval '90 seconds'
);
CREATE UNIQUE INDEX dot_dictation_active ON dot_dictation(owner_id,actor_id) WHERE state IN ('queued','running');
CREATE INDEX dot_dictation_expiry ON dot_dictation(expires_at);
CREATE UNLOGGED TABLE dot_transcription_service (
  owner_id text PRIMARY KEY,
  available_until timestamptz NOT NULL
);
