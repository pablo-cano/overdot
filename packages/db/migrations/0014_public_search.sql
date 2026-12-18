ALTER TABLE "task" ADD COLUMN "search_web" boolean DEFAULT false NOT NULL;
ALTER TABLE "conversation_turn" ADD COLUMN "search_web" boolean DEFAULT false NOT NULL;
ALTER TABLE "task" ADD CONSTRAINT "task_search_scope" CHECK (not "search_web" or ("research_urls" = '[]'::jsonb and "parent_id" is null and "coding_repository_id" is null and "coding_consent_id" is null and "conversation_id" is null and "scheduled_for" is null and not "include_knowledge" and "max_children" = 0 and "catalog_connection" is null and "review_connection" is null));
CREATE TABLE "web_search" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "owner_id" text NOT NULL REFERENCES "workspace" ("owner_id") ON DELETE cascade,
  "task_id" uuid UNIQUE,
  "turn_id" uuid UNIQUE REFERENCES "conversation_turn" ("id") ON DELETE cascade,
  "knowledge_id" uuid REFERENCES "knowledge_entry" ("id") ON DELETE set null,
  "evidence" jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "search_one_subject" CHECK (("task_id" is null) <> ("turn_id" is null)),
  CONSTRAINT "search_owned_task_fk" FOREIGN KEY ("owner_id", "task_id") REFERENCES "task" ("owner_id", "id") ON DELETE cascade
);
CREATE INDEX "web_search_recent_idx" ON "web_search" ("created_at");
