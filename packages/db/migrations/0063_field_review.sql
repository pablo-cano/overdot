CREATE TABLE field_review (
 id uuid PRIMARY KEY,
 owner_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 project_id uuid NOT NULL REFERENCES project(id) ON DELETE CASCADE,
 artifact_id uuid NOT NULL REFERENCES artifact(id) ON DELETE CASCADE,
 page integer NOT NULL CHECK (page BETWEEN 1 AND 32),
 digest text NOT NULL,
 name text NOT NULL,
 fields jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX field_review_project ON field_review(owner_id, project_id, created_at DESC);
--> statement-breakpoint
CREATE FUNCTION clear_file_reviews() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM field_review WHERE artifact_id=NEW.id;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER clear_file_reviews AFTER UPDATE OF state ON artifact FOR EACH ROW WHEN (NEW.state='removed') EXECUTE FUNCTION clear_file_reviews();
