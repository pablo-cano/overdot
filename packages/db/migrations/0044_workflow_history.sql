CREATE TABLE workflow_history (
 chain_id uuid NOT NULL REFERENCES work_chain(id) ON DELETE CASCADE,
 revision integer NOT NULL CHECK (revision >= 0),
 owner_id text NOT NULL,
 task_id uuid NOT NULL,
 step integer NOT NULL CHECK (step BETWEEN 1 AND 8),
 kind text NOT NULL CHECK (kind IN ('assigned','held','resumed','edited','review','approved','rejected','handoff','recovered','blocked','done','failed','stopped')),
 result text,
 next_task uuid,
 source_task uuid,
 reviewer boolean NOT NULL DEFAULT false,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(chain_id,revision),
 FOREIGN KEY(owner_id,task_id) REFERENCES task(owner_id,id) ON DELETE CASCADE,
 FOREIGN KEY(owner_id,next_task) REFERENCES task(owner_id,id) ON DELETE CASCADE,
 FOREIGN KEY(owner_id,source_task) REFERENCES task(owner_id,id) ON DELETE CASCADE
);
CREATE INDEX workflow_history_task ON workflow_history(owner_id,task_id,revision DESC);
CREATE INDEX workflow_history_next ON workflow_history(owner_id,next_task) WHERE next_task IS NOT NULL;
