CREATE TABLE rule_history (
 rule_id uuid REFERENCES memory_rule(id) ON DELETE CASCADE,
 version integer NOT NULL, body text NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(rule_id,version)
);
--> statement-breakpoint
INSERT INTO rule_history(rule_id,version,body,recorded_at)
 SELECT id,version,body,changed_at FROM memory_rule WHERE body IS NOT NULL;
--> statement-breakpoint
CREATE TABLE rule_origin (
 rule_id uuid NOT NULL REFERENCES memory_rule(id) ON DELETE CASCADE,
 task_id uuid NOT NULL REFERENCES task(id) ON DELETE CASCADE,
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(rule_id,task_id)
);
