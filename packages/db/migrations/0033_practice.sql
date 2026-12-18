CREATE TABLE practice_setting (
 owner_id text PRIMARY KEY REFERENCES workspace(owner_id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false, changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE memory_rule (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 agent_id uuid, project_id uuid, topic text NOT NULL, title text NOT NULL, body text, pending text, alternative text, other_hits integer NOT NULL DEFAULT 0,
 hits integer NOT NULL DEFAULT 1, version integer NOT NULL DEFAULT 0, stamp integer NOT NULL DEFAULT 1,
 changed_at timestamptz NOT NULL DEFAULT now(), skill_id uuid,
 UNIQUE NULLS NOT DISTINCT(owner_id,agent_id,project_id,topic),
 CHECK(agent_id IS NULL OR project_id IS NULL),
 CHECK(pending IS NOT NULL OR body IS NOT NULL),
 FOREIGN KEY(owner_id,agent_id) REFERENCES agent(owner_id,id) ON DELETE CASCADE,
 FOREIGN KEY(owner_id,project_id) REFERENCES project(owner_id,id) ON DELETE CASCADE,
 FOREIGN KEY(owner_id,skill_id) REFERENCES workspace_skill(owner_id,id) ON DELETE CASCADE
);
CREATE INDEX memory_rule_recent ON memory_rule(owner_id,changed_at DESC);
CREATE TABLE skill_outcome (
 owner_id text NOT NULL, task_id uuid NOT NULL REFERENCES task(id) ON DELETE CASCADE,
 skill_id uuid NOT NULL, revision integer NOT NULL, passed boolean NOT NULL,
 PRIMARY KEY(task_id,skill_id),
 FOREIGN KEY(owner_id,skill_id,revision) REFERENCES skill_revision(owner_id,skill_id,revision) ON DELETE CASCADE
);
CREATE TABLE live_browser (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 actor text NOT NULL UNIQUE, login text NOT NULL REFERENCES session(id) ON DELETE CASCADE,
 agent_id uuid NOT NULL, project_id uuid, origin text NOT NULL, address text NOT NULL,
 restore boolean NOT NULL, started_at timestamptz, expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
 active_at timestamptz NOT NULL DEFAULT now(), frame text, command text, seq integer NOT NULL DEFAULT 0,
 FOREIGN KEY(owner_id,agent_id) REFERENCES agent(owner_id,id) ON DELETE CASCADE,
 FOREIGN KEY(owner_id,project_id) REFERENCES project(owner_id,id) ON DELETE CASCADE
);
CREATE TABLE public_mcp_client (
 resource text NOT NULL, callback text NOT NULL, client_id text NOT NULL,
 PRIMARY KEY(resource,callback)
);
