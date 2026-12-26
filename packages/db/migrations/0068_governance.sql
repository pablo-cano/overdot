ALTER TABLE work_chain ADD COLUMN escalated_by text, ADD COLUMN coordinator text, ADD COLUMN quorum smallint NOT NULL DEFAULT 1 CHECK (quorum IN (1,2));
--> statement-breakpoint
CREATE TABLE workflow_vote (
 chain_id uuid NOT NULL REFERENCES work_chain(id) ON DELETE CASCADE,
 revision integer NOT NULL, reviewer text NOT NULL, approved boolean NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(chain_id,revision,reviewer)
);
--> statement-breakpoint
CREATE TABLE task_policy (
 owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 scope text NOT NULL CHECK(scope IN ('workspace','agent','project','task')), target text NOT NULL,
 revision integer NOT NULL, limits jsonb NOT NULL,
 PRIMARY KEY(owner_id,scope,target)
);
