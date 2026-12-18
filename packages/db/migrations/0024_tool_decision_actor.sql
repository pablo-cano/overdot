ALTER TABLE tool_work ADD COLUMN decided_actor_id text;
ALTER TABLE tool_work ADD CONSTRAINT tool_work_decision_actor CHECK(decided_actor_id IS NULL OR (owner_id ~ '^org_[a-f0-9-]{36}$' AND decided_by IS NOT NULL AND decided_actor_id ~ '^[A-Za-z0-9_-]{1,128}$' AND decided_actor_id !~ '^org_[a-f0-9-]{36}$'));
