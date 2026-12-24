ALTER TABLE task_attempt ADD COLUMN document_pages jsonb;
--> statement-breakpoint
ALTER TABLE mcp_effect ADD COLUMN reconciled_at timestamptz;
--> statement-breakpoint
ALTER TABLE skill_trial ADD COLUMN simulation smallint CHECK (simulation = 1);
