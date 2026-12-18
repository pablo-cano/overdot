ALTER TABLE automation DROP CONSTRAINT automation_active_cursor,
ADD CONSTRAINT automation_active_cursor CHECK ((next_at IS NOT NULL) = (rule->>'kind'<>'event' AND enabled AND cancelled_at IS NULL AND emitted < max_runs) AND (cancelled_at IS NULL OR NOT enabled));

ALTER TABLE agent_fallback ADD COLUMN secondary_provider agent_provider;
ALTER TABLE task ADD COLUMN secondary_provider agent_provider, ADD COLUMN original_provider agent_provider, ADD COLUMN rehearsal boolean NOT NULL DEFAULT false;
ALTER TABLE conversation_turn ADD COLUMN secondary_provider agent_provider, ADD COLUMN original_provider agent_provider;
CREATE OR REPLACE FUNCTION snapshot_secondary() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE candidate uuid;
BEGIN
 IF NEW.model IS NULL THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME = 'task' THEN
   IF NEW.parent_id IS NOT NULL OR NEW.coding_repository_id IS NOT NULL OR NEW.rehearsal THEN RETURN NEW; END IF;
   candidate := NEW.agent_id;
 ELSE
   SELECT agent_id INTO candidate FROM conversation WHERE id=NEW.conversation_id;
 END IF;
 SELECT f.secondary,f.secondary_provider INTO NEW.secondary_model,NEW.secondary_provider FROM agent_fallback f JOIN agent a ON a.id=f.agent_id AND a.owner_id=f.owner_id
 WHERE f.agent_id=candidate AND a.provider=NEW.provider AND f.primary_model=NEW.model AND a.model=NEW.model;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER task_notification AFTER UPDATE OF state ON task FOR EACH ROW
 WHEN(NOT NEW.rehearsal AND NEW.lesson_source IS NULL AND NEW.state='completed' AND OLD.state IS DISTINCT FROM NEW.state)
 EXECUTE FUNCTION notify_routines('completed');
CREATE OR REPLACE TRIGGER task_opportunities AFTER UPDATE OF state ON task FOR EACH ROW WHEN(NOT NEW.rehearsal) EXECUTE FUNCTION detect_opportunity();

CREATE TABLE work_chain (
 id uuid PRIMARY KEY, owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 agent_id uuid NOT NULL, plan jsonb NOT NULL, current_task uuid NOT NULL REFERENCES task(id) ON DELETE CASCADE,
 position integer NOT NULL DEFAULT 0, status text NOT NULL CHECK(status IN ('running','waiting','done','failed','stopped')),
 history jsonb NOT NULL DEFAULT '[]',created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(owner_id,agent_id) REFERENCES agent(owner_id,id) ON DELETE CASCADE);
CREATE INDEX work_chain_pending ON work_chain(current_task) WHERE status='running';
CREATE INDEX work_chain_history ON work_chain(owner_id,created_at DESC);
CREATE TABLE research_group (
 id uuid PRIMARY KEY, owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 objective text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE research_item (
 group_id uuid NOT NULL REFERENCES research_group(id) ON DELETE CASCADE,
 url text NOT NULL, task_id uuid NOT NULL REFERENCES task(id) ON DELETE CASCADE, PRIMARY KEY(group_id,url));
CREATE INDEX research_group_owner ON research_group(owner_id,created_at DESC);

ALTER TABLE studio_page ADD COLUMN auto_refresh boolean NOT NULL DEFAULT false, ADD COLUMN audience jsonb NOT NULL DEFAULT '{}';
ALTER TABLE studio_connector ADD COLUMN observe boolean NOT NULL DEFAULT false, ADD COLUMN match_text text,
 ADD COLUMN noticed_at timestamptz, ADD COLUMN poll_after timestamptz, ADD COLUMN poll_token uuid;
CREATE FUNCTION observed_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.revision<>OLD.revision THEN
 NEW.poll_token:=NULL;
 NEW.noticed_at:=NULL;
 NEW.observe:=false;
 NEW.match_text:=NULL;
 IF OLD.state IN ('pending','testing') AND NEW.state IN ('testing','ready','failed') AND NEW.manual IS NOT DISTINCT FROM OLD.manual AND NEW.profile=OLD.profile THEN
 UPDATE studio_page SET connector_revision=NEW.revision WHERE owner_id=NEW.owner_id AND connector=NEW.id AND connector_revision=OLD.revision;
 END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER observed_connector BEFORE UPDATE ON studio_connector FOR EACH ROW EXECUTE FUNCTION observed_revision();
CREATE FUNCTION revoke_page_reader() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE studio_page p SET audience=audience-OLD.account_id,revision=revision+1 FROM workspace w
 WHERE p.owner_id=w.owner_id AND w.organization_id=OLD.organization_id AND audience ? OLD.account_id;
 RETURN OLD;
END $$;
CREATE TRIGGER remove_page_reader AFTER DELETE ON organization_member FOR EACH ROW EXECUTE FUNCTION revoke_page_reader();

ALTER TABLE memory_digest ADD COLUMN scanned_model text, ADD COLUMN scanned_parts integer;
CREATE TABLE memory_pair (
 a uuid NOT NULL REFERENCES memory_digest(note_id) ON DELETE CASCADE,
 b uuid NOT NULL REFERENCES memory_digest(note_id) ON DELETE CASCADE,
 model text NOT NULL, score real NOT NULL, PRIMARY KEY(a,b), CHECK(a<b));
CREATE INDEX memory_pair_other ON memory_pair(b);
ALTER TABLE workspace_skill ADD COLUMN archived boolean NOT NULL DEFAULT false;
CREATE FUNCTION active_skill() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM workspace_skill s WHERE s.owner_id=NEW.owner_id AND s.id=NEW.skill_id AND NOT s.archived FOR SHARE)
 THEN RAISE EXCEPTION 'Skill unavailable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER require_active_skill BEFORE INSERT OR UPDATE ON agent_skill FOR EACH ROW EXECUTE FUNCTION active_skill();
