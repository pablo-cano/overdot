ALTER TABLE "task" ADD COLUMN "document_format" text;
ALTER TABLE "conversation_turn" ADD COLUMN "document_format" text, ADD COLUMN "attachment_ids" jsonb DEFAULT '[]'::jsonb NOT NULL, ADD COLUMN "stopped" boolean DEFAULT false NOT NULL;
ALTER TABLE "task" ADD CONSTRAINT "task_document_scope" CHECK ("document_format" is null or ("document_format" in ('pdf','docx','xlsx','pptx') and "parent_id" is null and "coding_repository_id" is null and "scheduled_for" is null and "max_children" = 0 and "catalog_connection" is null and "review_connection" is null));
ALTER TABLE "conversation_turn" ADD CONSTRAINT "turn_work_scope" CHECK (jsonb_typeof("attachment_ids") = 'array' and jsonb_array_length("attachment_ids") <= 3 and (not "search_web" or "attachment_ids" = '[]'::jsonb) and ("document_format" is null or "document_format" in ('pdf','docx','xlsx','pptx')) and (not "stopped" or "state" = 'failed'));

CREATE TABLE "artifact" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "owner_id" text NOT NULL REFERENCES "workspace" ("owner_id") ON DELETE cascade,
  "project_id" uuid,
  "conversation_id" uuid,
  "task_id" uuid,
  "turn_id" uuid REFERENCES "conversation_turn" ("id") ON DELETE cascade,
  "filename" text NOT NULL,
  "format" text NOT NULL,
  "origin" text NOT NULL,
  "state" text DEFAULT 'staging' NOT NULL,
  "sha256" text NOT NULL,
  "bytes" integer NOT NULL,
  "provenance" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "purged_at" timestamp with time zone,
  CONSTRAINT "artifact_owned_project_fk" FOREIGN KEY ("owner_id", "project_id") REFERENCES "project" ("owner_id", "id") ON DELETE cascade,
  CONSTRAINT "artifact_owned_conversation_fk" FOREIGN KEY ("owner_id", "conversation_id") REFERENCES "conversation" ("owner_id", "id") ON DELETE cascade,
  CONSTRAINT "artifact_owned_task_fk" FOREIGN KEY ("owner_id", "task_id") REFERENCES "task" ("owner_id", "id") ON DELETE cascade,
  CONSTRAINT "artifact_contract" CHECK ("sha256" ~ '^[0-9a-f]{64}$' and "bytes" between 1 and 4194304 and char_length("filename") between 3 and 120 and "format" in ('text','markdown','json','csv','pdf','docx','xlsx','pptx') and "state" in ('staging','ready','removed') and ("purged_at" is null or "state" = 'removed') and
    (("origin" = 'upload' and "task_id" is null and "turn_id" is null and ("project_id" is not null or "conversation_id" is not null)) or ("origin" = 'generated' and (("task_id" is null) <> ("turn_id" is null)))))
);
CREATE INDEX "artifact_owner_idx" ON "artifact" ("owner_id", "created_at" DESC);
CREATE INDEX "artifact_cleanup_idx" ON "artifact" ("created_at") WHERE "purged_at" is null;
CREATE UNIQUE INDEX "artifact_task_output_idx" ON "artifact" ("task_id", "format") WHERE "task_id" is not null and "state" <> 'removed';
CREATE UNIQUE INDEX "artifact_turn_output_idx" ON "artifact" ("turn_id", "format") WHERE "turn_id" is not null and "state" <> 'removed';
CREATE TABLE "artifact_extract" (
  "artifact_id" uuid PRIMARY KEY REFERENCES "artifact" ("id") ON DELETE cascade,
  "excerpt" text NOT NULL,
  CONSTRAINT "artifact_extract_bound" CHECK (char_length("excerpt") between 1 and 7200)
);
