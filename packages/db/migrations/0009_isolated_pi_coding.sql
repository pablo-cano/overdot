CREATE TABLE "coding_repository" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"revision" text NOT NULL,
	"branch" text,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "coding_repository_owner_id_id_unique" UNIQUE("owner_id","id")
);

ALTER TABLE "task_attempt" ADD COLUMN "coding_activity" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "task_attempt" ADD COLUMN "coding_result" jsonb;
ALTER TABLE "task" ADD COLUMN "coding_repository_id" uuid;
ALTER TABLE "coding_repository" ADD CONSTRAINT "coding_repository_owner_id_workspace_owner_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."workspace"("owner_id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "coding_repository_owner_idx" ON "coding_repository" USING btree ("owner_id","created_at");
ALTER TABLE "task" ADD CONSTRAINT "task_owned_coding_repository_fk" FOREIGN KEY ("owner_id","coding_repository_id") REFERENCES "public"."coding_repository"("owner_id","id") ON DELETE no action ON UPDATE no action;
CREATE UNIQUE INDEX "task_one_active_coding_per_account" ON "task" USING btree ("owner_id") WHERE "task"."coding_repository_id" is not null and "task"."state" in ('queued','running','cancel_requested','retry_wait');
ALTER TABLE "task" ADD CONSTRAINT "task_coding_boundary" CHECK ("task"."coding_repository_id" is null or ("task"."provider" = 'deterministic' and "task"."parent_id" is null and "task"."project_id" is null and "task"."conversation_id" is null and "task"."scheduled_for" is null and "task"."max_children" = 0 and "task"."catalog_connection" is null and "task"."review_connection" is null));