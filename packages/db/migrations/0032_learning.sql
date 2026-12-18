ALTER TABLE task ADD COLUMN learn boolean NOT NULL DEFAULT false,
  ADD COLUMN navigation text CHECK (navigation IN ('temporary','remember')),
  ADD CONSTRAINT task_navigation_scope CHECK (navigation IS NULL OR (jsonb_array_length(research_urls)=1 AND NOT include_knowledge AND NOT search_web AND parent_id IS NULL AND scheduled_for IS NULL));
ALTER TABLE task_attempt ADD COLUMN recall jsonb, ADD COLUMN suggestion jsonb;
ALTER TABLE conversation_turn ADD COLUMN recall jsonb;
CREATE TABLE task_lesson (
 task_id uuid NOT NULL REFERENCES task(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('memory','skill')),
 digest text NOT NULL,
 draft jsonb,
 reviewer text,
 target uuid,
 revision integer NOT NULL DEFAULT 1,
 decided_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(task_id,kind),
 CHECK ((draft IS NULL)=(decided_at IS NOT NULL))
);
CREATE TABLE navigation_profile (
 owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 actor text NOT NULL, agent_id uuid NOT NULL, project text NOT NULL, origin text NOT NULL,
 sealed text, expires_at timestamptz NOT NULL DEFAULT now(), lease_until timestamptz, lease_id uuid,
 PRIMARY KEY(owner_id,actor,agent_id,project,origin),
 FOREIGN KEY(owner_id,agent_id) REFERENCES agent(owner_id,id) ON DELETE CASCADE
);
CREATE TABLE mcp_login (
 nonce text PRIMARY KEY, actor text NOT NULL, owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 request jsonb NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE mcp_effect (
 id uuid PRIMARY KEY, owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 connector uuid NOT NULL, revision integer NOT NULL, actor text NOT NULL, tool text NOT NULL, fingerprint text NOT NULL,
 parameters text NOT NULL, state text NOT NULL CHECK (state IN ('review','approved','running','done','uncertain','cancelled')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 reading text
);
CREATE INDEX mcp_effect_queue ON mcp_effect(state,created_at);
