CREATE TABLE memory_vector (
 note_id uuid REFERENCES knowledge_entry(id) ON DELETE CASCADE,
 rule_id uuid REFERENCES memory_rule(id) ON DELETE CASCADE,
 version integer NOT NULL, model text NOT NULL, part integer NOT NULL, embedding real[] NOT NULL,
 CHECK (num_nonnulls(note_id,rule_id)=1),
 UNIQUE NULLS NOT DISTINCT(note_id,rule_id,part)
);
CREATE INDEX memory_vector_rule ON memory_vector(rule_id) WHERE rule_id IS NOT NULL;
CREATE FUNCTION discard_vectors() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='memory_rule' THEN DELETE FROM memory_vector WHERE rule_id=OLD.id;
 ELSE DELETE FROM memory_vector WHERE note_id=OLD.id;
 DELETE FROM memory_digest WHERE note_id=OLD.id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER invalidate_note AFTER UPDATE OF version,title,body ON knowledge_entry FOR EACH ROW EXECUTE FUNCTION discard_vectors();
CREATE TRIGGER invalidate_rule AFTER UPDATE OF body ON memory_rule FOR EACH ROW WHEN(OLD.body IS DISTINCT FROM NEW.body) EXECUTE FUNCTION discard_vectors();
CREATE FUNCTION memory_similarity(a real[],b real[]) RETURNS double precision LANGUAGE SQL IMMUTABLE STRICT PARALLEL SAFE AS $$
 SELECT sum(x::double precision*y) FROM unnest(a,b) AS v(x,y) WHERE cardinality(a)=cardinality(b)
$$;
ALTER TABLE practice_setting ADD COLUMN dreaming boolean NOT NULL DEFAULT false, ADD COLUMN reviewed_at timestamptz;
CREATE TABLE memory_digest (
 note_id uuid PRIMARY KEY REFERENCES knowledge_entry(id) ON DELETE CASCADE,
 version integer NOT NULL, topic text NOT NULL, fingerprint text NOT NULL
);
CREATE INDEX digest_cluster ON memory_digest(topic,fingerprint);
CREATE TABLE skill_trial (
 id uuid PRIMARY KEY, owner_id text NOT NULL, skill_id uuid NOT NULL, revision integer NOT NULL,
 expected text NOT NULL, baseline uuid NOT NULL, candidate uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(owner_id,skill_id,revision) REFERENCES skill_revision(owner_id,skill_id,revision) ON DELETE CASCADE,
 FOREIGN KEY(owner_id,baseline) REFERENCES task(owner_id,id) ON DELETE CASCADE,
 FOREIGN KEY(owner_id,candidate) REFERENCES task(owner_id,id) ON DELETE CASCADE
);
CREATE INDEX trial_baseline ON skill_trial(baseline);
CREATE INDEX trial_candidate ON skill_trial(candidate);
CREATE INDEX trial_recent ON skill_trial(owner_id,created_at DESC);
CREATE TABLE event_binding (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id text NOT NULL, automation_id uuid NOT NULL UNIQUE,
 version integer NOT NULL, digest text UNIQUE, event text NOT NULL CHECK(event IN ('webhook','completed','knowledge')),
 created_at timestamptz NOT NULL DEFAULT now(), CHECK((digest IS NOT NULL)=(event='webhook')),
 FOREIGN KEY(owner_id,automation_id) REFERENCES automation(owner_id,id) ON DELETE CASCADE
);
CREATE TABLE event_delivery (
 binding_id uuid NOT NULL REFERENCES event_binding ON DELETE CASCADE, request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(binding_id,request_id)
);
ALTER TABLE event_delivery ADD COLUMN processed boolean NOT NULL DEFAULT false;
CREATE INDEX pending_delivery ON event_delivery(created_at) WHERE NOT processed;
CREATE FUNCTION notify_routines() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='task' THEN
  IF NEW.parent_id IS NOT NULL OR EXISTS(SELECT 1 FROM automation_occurrence WHERE task_id=NEW.id)
    OR EXISTS(SELECT 1 FROM skill_trial WHERE baseline=NEW.id OR candidate=NEW.id) THEN RETURN NEW; END IF;
 END IF;
 INSERT INTO event_delivery(binding_id,request_id)
 SELECT b.id,NEW.id FROM event_binding b JOIN automation a ON a.id=b.automation_id AND a.version=b.version
 WHERE b.owner_id=NEW.owner_id AND b.event=TG_ARGV[0] AND a.enabled
 AND (a.project_id IS NULL OR a.project_id=NEW.project_id)
 AND (SELECT count(*) FROM event_delivery d WHERE d.binding_id=b.id AND NOT d.processed)<100
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER task_notification AFTER UPDATE OF state ON task FOR EACH ROW WHEN(NEW.state='completed' AND OLD.state IS DISTINCT FROM NEW.state) EXECUTE FUNCTION notify_routines('completed');
CREATE TRIGGER note_notification AFTER INSERT ON knowledge_entry FOR EACH ROW EXECUTE FUNCTION notify_routines('knowledge');
CREATE TABLE studio_page (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 title text NOT NULL, body text NOT NULL, widgets jsonb NOT NULL, revision integer NOT NULL DEFAULT 1,
 project_id uuid, updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(owner_id,project_id) REFERENCES project(owner_id,id) ON DELETE CASCADE
);
CREATE INDEX page_recent ON studio_page(owner_id,updated_at DESC);
ALTER TABLE live_browser ADD COLUMN dynamic boolean NOT NULL DEFAULT false;
CREATE TABLE site_vault (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE, agent_id uuid NOT NULL, project_id uuid,
 address text NOT NULL, sealed text NOT NULL, UNIQUE NULLS NOT DISTINCT(owner_id,agent_id,project_id,address),
 FOREIGN KEY(owner_id,agent_id) REFERENCES agent(owner_id,id) ON DELETE CASCADE,
 FOREIGN KEY(owner_id,project_id) REFERENCES project(owner_id,id) ON DELETE CASCADE
);
