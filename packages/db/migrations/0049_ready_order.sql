ALTER TABLE task ADD COLUMN priority smallint NOT NULL DEFAULT 0 CHECK(priority BETWEEN -1 AND 1),
  ADD COLUMN queue_rank bigint, ADD COLUMN order_revision integer NOT NULL DEFAULT 0;
CREATE TABLE task_order_change (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  task_id uuid NOT NULL REFERENCES task(id) ON DELETE CASCADE,
  actor text NOT NULL, operation text NOT NULL, priority smallint NOT NULL, changed_at timestamptz NOT NULL DEFAULT now()
);
