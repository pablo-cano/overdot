CREATE TABLE learning_case (
 owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 id uuid NOT NULL, revision integer NOT NULL CHECK (revision>0),
 agent_id uuid NOT NULL, project_id uuid REFERENCES project(id) ON DELETE CASCADE,
 sample jsonb NOT NULL, saved_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_id,id,revision),
 FOREIGN KEY(owner_id,agent_id) REFERENCES agent(owner_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE case_execution (
 owner_id text NOT NULL, case_id uuid NOT NULL, revision integer NOT NULL,
 suite uuid NOT NULL, task_id uuid PRIMARY KEY, profile integer NOT NULL,
 FOREIGN KEY(owner_id,case_id,revision) REFERENCES learning_case(owner_id,id,revision) ON DELETE CASCADE,
 FOREIGN KEY(owner_id,task_id) REFERENCES task(owner_id,id) ON DELETE CASCADE,
 UNIQUE(owner_id,suite,case_id)
);
