ALTER TABLE knowledge_entry ADD COLUMN import_batch uuid;
CREATE INDEX knowledge_import_batch ON knowledge_entry(owner_id,import_batch) WHERE import_batch IS NOT NULL;
ALTER TABLE studio_page ADD COLUMN connector uuid, ADD COLUMN connector_revision integer,
 ADD CONSTRAINT page_connector_owner FOREIGN KEY(owner_id,connector) REFERENCES studio_connector(owner_id,id) ON DELETE SET NULL (connector);
ALTER TABLE task_lesson ADD COLUMN rehearsal uuid REFERENCES task(id) ON DELETE SET NULL;
ALTER TABLE task ADD COLUMN lesson_source uuid REFERENCES task(id) ON DELETE SET NULL;
CREATE OR REPLACE TRIGGER task_notification AFTER UPDATE OF state ON task FOR EACH ROW
 WHEN(NEW.lesson_source IS NULL AND NEW.state='completed' AND OLD.state IS DISTINCT FROM NEW.state)
 EXECUTE FUNCTION notify_routines('completed');
CREATE OR REPLACE FUNCTION detect_opportunity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE reason text;
BEGIN
 IF NEW.state=OLD.state OR NEW.state NOT IN ('completed','failed') OR NEW.parent_id IS NOT NULL OR
 NOT EXISTS(SELECT FROM work_preference WHERE owner_id=NEW.owner_id AND proactive) THEN RETURN NEW; END IF;
 IF NEW.lesson_source IS NOT NULL OR EXISTS(SELECT FROM skill_trial WHERE baseline=NEW.id OR candidate=NEW.id) THEN RETURN NEW; END IF;
 IF NEW.state='failed' THEN reason:='failure';
 ELSIF NEW.scheduled_for IS NULL AND NEW.event_data IS NULL AND NOT EXISTS(SELECT FROM automation_occurrence WHERE task_id=NEW.id) AND EXISTS(
 SELECT FROM task t WHERE t.owner_id=NEW.owner_id AND t.id<>NEW.id AND t.agent_id=NEW.agent_id AND
 t.project_id IS NOT DISTINCT FROM NEW.project_id AND t.state='completed' AND t.lesson_source IS NULL AND t.parent_id IS NULL AND t.scheduled_for IS NULL
 AND t.event_data IS NULL AND NOT EXISTS(SELECT FROM automation_occurrence WHERE task_id=t.id)
 AND NOT EXISTS(SELECT FROM skill_trial WHERE baseline=t.id OR candidate=t.id) AND t.created_at>now()-interval '30 days' AND lower(trim(t.objective))=lower(trim(NEW.objective))
 ) THEN reason:='routine';
 END IF;
 IF reason IS NOT NULL THEN
 INSERT INTO work_opportunity(owner_id,task_id,kind) VALUES(NEW.owner_id,NEW.id,reason) ON CONFLICT DO NOTHING;
 DELETE FROM work_opportunity WHERE id IN (SELECT id FROM work_opportunity WHERE owner_id=NEW.owner_id ORDER BY created_at DESC OFFSET 30);
 END IF;
 RETURN NEW;
END $$;
