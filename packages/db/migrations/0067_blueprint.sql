CREATE TABLE workflow_blueprint (
 owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 id uuid NOT NULL, revision integer NOT NULL CHECK (revision>0),
 definition jsonb NOT NULL,
 source_id uuid REFERENCES work_chain(id) ON DELETE SET NULL,
 saved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_id,id,revision)
);
--> statement-breakpoint
ALTER TABLE work_chain ADD COLUMN blueprint_id uuid, ADD COLUMN blueprint_revision integer,
 ADD FOREIGN KEY (owner_id,blueprint_id,blueprint_revision) REFERENCES workflow_blueprint(owner_id,id,revision);
