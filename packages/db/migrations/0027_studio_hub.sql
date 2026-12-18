ALTER TABLE project ADD COLUMN team_revision integer NOT NULL DEFAULT 0 CHECK (team_revision >= 0);
CREATE TABLE project_agent (
  owner_id text NOT NULL,
  project_id uuid NOT NULL,
  agent_id uuid NOT NULL,
  responsibility text NOT NULL CHECK (char_length(btrim(responsibility)) BETWEEN 1 AND 120),
  coordinator boolean NOT NULL,
  PRIMARY KEY (owner_id,project_id,agent_id),
  FOREIGN KEY (owner_id,project_id) REFERENCES project (owner_id,id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id,agent_id) REFERENCES agent (owner_id,id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX project_one_coordinator ON project_agent(owner_id, project_id) WHERE coordinator;
CREATE TABLE studio_release (
  owner_id text NOT NULL REFERENCES workspace (owner_id) ON DELETE CASCADE,
  series uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  recipe jsonb NOT NULL CHECK (jsonb_typeof(recipe)='object' AND octet_length(recipe::text)<24000),
  published_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz,
  PRIMARY KEY(owner_id,series,revision)
);
CREATE TABLE studio_install (
  owner_id text NOT NULL REFERENCES workspace (owner_id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  series uuid NOT NULL,
  revision integer NOT NULL,
  resource_id uuid NOT NULL,
  installed_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(owner_id,request_id)
);
CREATE TABLE studio_connector (
  owner_id text NOT NULL REFERENCES workspace (owner_id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  profile text NOT NULL,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  agent_id uuid,
  enabled boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1,
  state text NOT NULL DEFAULT 'idle' CHECK (state IN ('idle','pending','testing','ready','failed')),
  tested_at timestamptz,
  requested_at timestamptz,
  tools jsonb NOT NULL DEFAULT '[]',
  reading text,
  failure text,
  PRIMARY KEY(owner_id,id),
  FOREIGN KEY(owner_id,agent_id) REFERENCES agent (owner_id,id) ON DELETE CASCADE
);
CREATE INDEX studio_pending ON studio_connector(requested_at) WHERE state IN ('pending','testing');

ALTER TABLE task ADD COLUMN connector_pin jsonb CHECK (connector_pin IS NULL OR (jsonb_typeof(connector_pin)='object' AND octet_length(connector_pin::text)<512));
