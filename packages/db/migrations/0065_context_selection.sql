ALTER TABLE project ADD COLUMN reference_policy jsonb;
--> statement-breakpoint
ALTER TABLE conversation_turn ADD COLUMN selection jsonb;
--> statement-breakpoint
ALTER TABLE task_attempt ADD COLUMN selection jsonb;
