ALTER TABLE "task" ADD COLUMN "research_urls" jsonb DEFAULT '[]'::jsonb NOT NULL, ADD COLUMN "research_ledger" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "task" ADD CONSTRAINT "task_research_scope" CHECK (jsonb_typeof("research_urls") = 'array' and jsonb_typeof("research_ledger") = 'array' and jsonb_array_length("research_ledger") <= jsonb_array_length("research_urls") and jsonb_array_length("research_urls") <= 3 and
  ("research_urls" = '[]'::jsonb or ("parent_id" is null and "coding_repository_id" is null and "coding_consent_id" is null and "conversation_id" is null and "scheduled_for" is null and not "include_knowledge" and "max_children" = 0 and "catalog_connection" is null and "review_connection" is null)));

CREATE TABLE "task_report" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "owner_id" text NOT NULL,
  "task_id" uuid NOT NULL,
  "attempt" integer NOT NULL,
  "format" text NOT NULL,
  "sha256" text NOT NULL,
  "bytes" integer NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "task_report_owned_task_fk" FOREIGN KEY ("owner_id", "task_id") REFERENCES "task" ("owner_id", "id") ON DELETE cascade,
  CONSTRAINT "task_report_attempt_fk" FOREIGN KEY ("task_id", "attempt") REFERENCES "task_attempt" ("task_id", "number") ON DELETE cascade,
  UNIQUE ("task_id", "format"),
  CONSTRAINT "task_report_shape" CHECK ("sha256" ~ '^[0-9a-f]{64}$' and "bytes" between 1 and 98304 and "format" in ('markdown','text','json','csv'))
);
CREATE INDEX "task_report_owner_idx" ON "task_report" ("owner_id");
CREATE TABLE "report_object" (
  "id" uuid PRIMARY KEY REFERENCES "task_report" ("id") ON DELETE cascade,
  "body" text NOT NULL,
  CONSTRAINT "report_object_bound" CHECK (octet_length("body") between 1 and 98304)
);
