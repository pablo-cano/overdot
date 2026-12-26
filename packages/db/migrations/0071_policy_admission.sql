ALTER TABLE task_policy DROP CONSTRAINT task_policy_scope_check,
 ADD CONSTRAINT task_policy_scope_check CHECK (scope IN ('workspace','agent','project','task','workflow','blueprint','application')),
 ADD COLUMN reserved integer NOT NULL DEFAULT 0 CHECK (reserved>=0);
--> statement-breakpoint
ALTER TABLE task ADD COLUMN admission jsonb;
--> statement-breakpoint
CREATE INDEX external_action_resource ON external_action(resource,app);
