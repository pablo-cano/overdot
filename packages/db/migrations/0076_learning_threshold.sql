ALTER TABLE learning_preference ADD COLUMN threshold integer NOT NULL DEFAULT 2 CHECK (threshold BETWEEN 2 AND 5);
--> statement-breakpoint
ALTER TABLE rule_origin ADD COLUMN correction bytea;
