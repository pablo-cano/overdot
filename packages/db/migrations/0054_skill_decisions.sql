CREATE TABLE evaluation_skill_decision (
  owner_id text NOT NULL,
  task_id uuid PRIMARY KEY,
  prior_task uuid NOT NULL,
  accepted boolean NOT NULL,
  skill_id uuid,
  decided_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(owner_id,task_id) REFERENCES task(owner_id,id) ON DELETE CASCADE,
  FOREIGN KEY(owner_id,prior_task) REFERENCES task(owner_id,id) ON DELETE CASCADE,
  CHECK (accepted = (skill_id IS NOT NULL))
);
