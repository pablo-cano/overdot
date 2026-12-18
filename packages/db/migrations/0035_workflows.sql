ALTER TABLE skill_trial ADD COLUMN forbidden text NOT NULL DEFAULT '', ADD COLUMN suite uuid;
ALTER TABLE event_binding ADD COLUMN fields jsonb NOT NULL DEFAULT '[]', ADD COLUMN conditions jsonb NOT NULL DEFAULT '[]';
ALTER TABLE event_delivery ADD COLUMN payload jsonb NOT NULL DEFAULT '{}';
CREATE TABLE work_preference (
 owner_id text PRIMARY KEY REFERENCES workspace(owner_id) ON DELETE CASCADE,
 proactive boolean NOT NULL DEFAULT false
);
CREATE TABLE action_receipt (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 subject uuid NOT NULL, seq integer NOT NULL, target text NOT NULL, operation text NOT NULL,
 digest text NOT NULL, state text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(owner_id,subject,seq)
);
CREATE TABLE agent_fallback (
 owner_id text NOT NULL, agent_id uuid PRIMARY KEY,
 primary_model text NOT NULL, secondary text NOT NULL,
 FOREIGN KEY(owner_id,agent_id) REFERENCES agent(owner_id,id) ON DELETE CASCADE
);
ALTER TABLE task ADD COLUMN secondary_model text, ADD COLUMN original_model text, ADD COLUMN event_data jsonb;
ALTER TABLE conversation_turn ADD COLUMN secondary_model text, ADD COLUMN original_model text;
ALTER TABLE task ADD COLUMN combined boolean NOT NULL DEFAULT false, DROP CONSTRAINT task_attachment_scope;
ALTER TABLE task ADD CONSTRAINT combined_scope CHECK (NOT combined OR (project_id IS NOT NULL AND research_urls<>'[]'::jsonb AND navigation IS NULL AND (attachment_ids<>'[]'::jsonb OR connector_pin IS NOT NULL)));
ALTER TABLE "task" ADD CONSTRAINT "task_attachment_scope" CHECK (jsonb_typeof("attachment_ids") = 'array' and jsonb_array_length("attachment_ids") <= 3 and ("attachment_ids" = '[]'::jsonb or
    (("project_id" is not null or "conversation_id" is not null) and "parent_id" is null and "coding_repository_id" is null and "coding_consent_id" is null and "scheduled_for" is null and not "search_web" and (combined or "research_urls" = '[]'::jsonb) and "max_children" = 0 and "catalog_connection" is null and "review_connection" is null)));

CREATE FUNCTION snapshot_secondary() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE candidate uuid;
BEGIN
 IF NEW.model IS NULL THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME = 'task' THEN
   IF NEW.parent_id IS NOT NULL OR NEW.coding_repository_id IS NOT NULL THEN RETURN NEW; END IF;
   candidate := NEW.agent_id;
 ELSE
   SELECT agent_id INTO candidate FROM conversation WHERE id=NEW.conversation_id;
 END IF;
 SELECT f.secondary INTO NEW.secondary_model FROM agent_fallback f JOIN agent a ON a.id=f.agent_id AND a.owner_id=f.owner_id
 WHERE f.agent_id=candidate AND a.provider=NEW.provider AND f.primary_model=NEW.model AND a.model=NEW.model;
 RETURN NEW;
END $$;
CREATE TRIGGER task_secondary BEFORE INSERT ON task FOR EACH ROW EXECUTE FUNCTION snapshot_secondary();
CREATE TRIGGER turn_secondary BEFORE INSERT ON conversation_turn FOR EACH ROW EXECUTE FUNCTION snapshot_secondary();

CREATE TABLE work_opportunity (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id text NOT NULL REFERENCES work_preference(owner_id) ON DELETE CASCADE,
 task_id uuid NOT NULL REFERENCES task(id) ON DELETE CASCADE, kind text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(owner_id,task_id,kind)
);
CREATE FUNCTION detect_opportunity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE reason text;
BEGIN
 IF NEW.state=OLD.state OR NEW.state NOT IN ('completed','failed') OR NEW.parent_id IS NOT NULL OR
 NOT EXISTS(SELECT FROM work_preference WHERE owner_id=NEW.owner_id AND proactive) THEN RETURN NEW; END IF;
 IF NEW.state='failed' THEN reason:='failure';
 ELSIF NEW.scheduled_for IS NULL AND NEW.event_data IS NULL AND EXISTS(
 SELECT FROM task t WHERE t.owner_id=NEW.owner_id AND t.id<>NEW.id AND t.agent_id=NEW.agent_id AND
 t.project_id IS NOT DISTINCT FROM NEW.project_id AND t.state='completed' AND t.created_at>now()-interval '30 days' AND lower(trim(t.objective))=lower(trim(NEW.objective))
 ) THEN reason:='routine';
 END IF;
 IF reason IS NOT NULL THEN
 INSERT INTO work_opportunity(owner_id,task_id,kind) VALUES(NEW.owner_id,NEW.id,reason) ON CONFLICT DO NOTHING;
 DELETE FROM work_opportunity WHERE id IN (SELECT id FROM work_opportunity WHERE owner_id=NEW.owner_id ORDER BY created_at DESC OFFSET 30);
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER task_opportunities AFTER UPDATE OF state ON task FOR EACH ROW EXECUTE FUNCTION detect_opportunity();

CREATE TABLE api_bundle(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 name text NOT NULL, definition jsonb NOT NULL, UNIQUE(owner_id,name)
);

ALTER TABLE skill_trial ADD COLUMN semantic_scores real[];
CREATE INDEX pending_skill_review ON skill_trial(created_at) WHERE semantic_scores IS NULL AND suite IS NOT NULL;
