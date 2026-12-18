CREATE TYPE "public"."knowledge_kind" AS ENUM('memory', 'decision', 'document');
CREATE TABLE "knowledge_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"project_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"kind" "knowledge_kind" NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knowledge_positive_version" CHECK ("knowledge_entry"."version" > 0),
	CONSTRAINT "knowledge_title_length" CHECK (btrim("knowledge_entry"."title") <> '' and char_length("knowledge_entry"."title") <= 100),
	CONSTRAINT "knowledge_body_length" CHECK (btrim("knowledge_entry"."body") <> '' and char_length("knowledge_entry"."body") <= 4000),
	CONSTRAINT "knowledge_source_length" CHECK (btrim("knowledge_entry"."source") <> '' and char_length("knowledge_entry"."source") <= 300)
);

CREATE TABLE "knowledge_revision" (
	"entry_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"kind" "knowledge_kind" NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"source" text NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	CONSTRAINT "knowledge_revision_entry_id_version_pk" PRIMARY KEY("entry_id","version"),
	CONSTRAINT "knowledge_revision_positive_version" CHECK ("knowledge_revision"."version" > 0)
);

CREATE TABLE "project" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"objective" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_owner_id_id_unique" UNIQUE("owner_id","id"),
	CONSTRAINT "project_name_length" CHECK (btrim("project"."name") <> '' and char_length("project"."name") <= 80),
	CONSTRAINT "project_objective_length" CHECK (char_length("project"."objective") <= 1600)
);

ALTER TABLE "conversation" ADD COLUMN "project_id" uuid;
ALTER TABLE "conversation" ADD COLUMN "include_knowledge" boolean DEFAULT false NOT NULL;
ALTER TABLE "task" ADD COLUMN "project_id" uuid;
ALTER TABLE "task" ADD COLUMN "include_knowledge" boolean DEFAULT false NOT NULL;
ALTER TABLE "workspace" ADD COLUMN "preferred_provider" "agent_provider" DEFAULT 'deterministic' NOT NULL;
ALTER TABLE "knowledge_entry" ADD CONSTRAINT "knowledge_owned_project_fk" FOREIGN KEY ("owner_id","project_id") REFERENCES "public"."project"("owner_id","id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "knowledge_revision" ADD CONSTRAINT "knowledge_revision_entry_id_knowledge_entry_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."knowledge_entry"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "project" ADD CONSTRAINT "project_owner_id_workspace_owner_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."workspace"("owner_id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "knowledge_project_recent_idx" ON "knowledge_entry" USING btree ("owner_id","project_id","updated_at" DESC NULLS LAST,"id" DESC NULLS LAST);
CREATE INDEX "knowledge_text_idx" ON "knowledge_entry" USING gin (to_tsvector('simple'::regconfig, "title" || ' ' || "body"));
CREATE INDEX "project_owner_recent_idx" ON "project" USING btree ("owner_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_owned_project_fk" FOREIGN KEY ("owner_id","project_id") REFERENCES "public"."project"("owner_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "task" ADD CONSTRAINT "task_owned_project_fk" FOREIGN KEY ("owner_id","project_id") REFERENCES "public"."project"("owner_id","id") ON DELETE no action ON UPDATE no action;
CREATE INDEX "conversation_project_recent_idx" ON "conversation" USING btree ("owner_id","project_id","updated_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "conversation"."project_id" is not null;
CREATE INDEX "task_project_created_idx" ON "task" USING btree ("owner_id","project_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST) WHERE "task"."project_id" is not null;
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_knowledge_scope" CHECK (not "conversation"."include_knowledge" or "conversation"."project_id" is not null);
ALTER TABLE "task" ADD CONSTRAINT "task_knowledge_scope" CHECK (not "task"."include_knowledge" or ("task"."project_id" is not null and "task"."provider" = 'openai'));