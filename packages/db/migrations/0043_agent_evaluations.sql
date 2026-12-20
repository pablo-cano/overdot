ALTER TABLE agent ADD COLUMN profile_revision integer NOT NULL DEFAULT 1;
CREATE TABLE agent_profile_revision (
  owner_id text NOT NULL,
  agent_id uuid NOT NULL,
  revision integer NOT NULL CHECK(revision>0),
  profile jsonb NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(owner_id,agent_id,revision),
  FOREIGN KEY(owner_id,agent_id) REFERENCES agent(owner_id,id) ON DELETE CASCADE
);
CREATE FUNCTION agent_profile(a agent) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
 SELECT jsonb_build_object('name',a.name,'description',a.description,'instructions',a.instructions,
  'appearance',a.appearance,'provider',a.provider,'model',a.model,'reasoningEffort',a.reasoning_effort,
  'knowledgeAccess',a.knowledge_access,'acceptDelegation',a.accept_delegation,'maxChildren',a.max_children,
  'toolLimit',a.tool_limit,'skillAssignmentsVersion',a.skill_assignments_version)
$$;
INSERT INTO agent_profile_revision(owner_id,agent_id,revision,profile)
 SELECT owner_id,id,profile_revision,agent_profile(a) FROM agent a;
CREATE FUNCTION next_agent_profile() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 NEW.profile_revision:=OLD.profile_revision + (agent_profile(NEW) IS DISTINCT FROM agent_profile(OLD))::int;
 RETURN NEW;
END $$;
CREATE FUNCTION save_agent_profile() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' OR OLD.profile_revision<>NEW.profile_revision THEN
   INSERT INTO agent_profile_revision(owner_id,agent_id,revision,profile)
   VALUES(NEW.owner_id,NEW.id,NEW.profile_revision,agent_profile(NEW));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER agent_revision BEFORE UPDATE ON agent FOR EACH ROW EXECUTE FUNCTION next_agent_profile();
CREATE TRIGGER agent_snapshot AFTER INSERT OR UPDATE ON agent FOR EACH ROW EXECUTE FUNCTION save_agent_profile();

CREATE TABLE agent_evaluation (
 id uuid PRIMARY KEY,
 owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 expected text NOT NULL CHECK (length(expected) BETWEEN 1 AND 160),
 first_task uuid NOT NULL,
 second_task uuid NOT NULL,
 first_revision integer NOT NULL,
 second_revision integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(first_task<>second_task),
 FOREIGN KEY(owner_id,first_task) REFERENCES task(owner_id,id) ON DELETE CASCADE,
 FOREIGN KEY(owner_id,second_task) REFERENCES task(owner_id,id) ON DELETE CASCADE
);
CREATE INDEX evaluation_recent ON agent_evaluation(owner_id,created_at DESC);
