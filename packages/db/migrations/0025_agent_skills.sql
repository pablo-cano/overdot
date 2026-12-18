ALTER TABLE agent ADD COLUMN skill_assignments_version integer NOT NULL DEFAULT 0 CONSTRAINT agent_skill_assignments_version CHECK (skill_assignments_version >= 0);

CREATE TABLE workspace_skill (
  owner_id text NOT NULL REFERENCES workspace (owner_id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  PRIMARY KEY (owner_id, id)
);

CREATE TABLE skill_revision (
  owner_id text NOT NULL,
  skill_id uuid NOT NULL,
  revision integer NOT NULL CONSTRAINT skill_revision_positive CHECK (revision > 0),
  name text NOT NULL CONSTRAINT skill_name_length CHECK (btrim(name) <> '' AND char_length(name) <= 60),
  instructions text NOT NULL CONSTRAINT skill_instructions_length CHECK (btrim(instructions) <> '' AND char_length(instructions) <= 2000),
  PRIMARY KEY (owner_id, skill_id, revision),
  CONSTRAINT revision_owned_skill_fk FOREIGN KEY (owner_id, skill_id) REFERENCES workspace_skill (owner_id, id) ON DELETE CASCADE
);

CREATE TABLE agent_skill (
  owner_id text NOT NULL,
  agent_id uuid NOT NULL,
  skill_id uuid NOT NULL,
  revision integer NOT NULL,
  position integer NOT NULL CONSTRAINT skill_assignment_position CHECK (position >= 0 AND position < 6),
  enabled boolean NOT NULL,
  PRIMARY KEY (agent_id, skill_id),
  UNIQUE (agent_id, position),
  CONSTRAINT assignment_owned_agent_fk FOREIGN KEY (owner_id, agent_id) REFERENCES agent (owner_id, id) ON DELETE CASCADE,
  CONSTRAINT assignment_owned_revision_fk FOREIGN KEY (owner_id, skill_id, revision) REFERENCES skill_revision (owner_id, skill_id, revision) ON DELETE CASCADE
);

CREATE INDEX agent_skill_revision_idx ON agent_skill (owner_id, skill_id, revision);

ALTER TABLE conversation_turn ADD COLUMN skill_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb
  CONSTRAINT turn_skill_snapshot_bound CHECK (jsonb_typeof(skill_snapshot) = 'array' AND jsonb_array_length(skill_snapshot) <= 6);
ALTER TABLE task ADD COLUMN skill_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb
  CONSTRAINT task_skill_snapshot_bound CHECK (jsonb_typeof(skill_snapshot) = 'array' AND jsonb_array_length(skill_snapshot) <= 6);
