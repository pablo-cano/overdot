CREATE TABLE "github_connection" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"installation_id" bigint NOT NULL,
	"approved" jsonb NOT NULL,
	"granted" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"catalog" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"status" text DEFAULT 'unchecked' NOT NULL,
	"generation" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "github_connection_owner_id_unique" UNIQUE("owner_id"),
	CONSTRAINT "github_connection_owner_id_id_unique" UNIQUE("owner_id","id")
);

CREATE TABLE "github_job" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"connection_id" uuid NOT NULL,
	"generation" integer NOT NULL,
	"request" jsonb NOT NULL,
	"state" text DEFAULT 'queued' NOT NULL,
	"result" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone
);

CREATE TABLE "github_publication" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"task_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"generation" integer NOT NULL,
	"repository_id" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	"parameters" jsonb NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"receipt" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_by" text,
	"started_at" timestamp with time zone,
	CONSTRAINT "publication_owner_decision" CHECK ("github_publication"."decided_by" is null or ("github_publication"."decided_by" = "github_publication"."owner_id" and "github_publication"."decided_at" is not null))
);

ALTER TABLE "coding_repository" DROP CONSTRAINT "coding_repository_policy";
ALTER TABLE "coding_repository" ADD COLUMN "verification_policy" jsonb;
ALTER TABLE "coding_repository" ADD COLUMN "github_connection_id" uuid;
ALTER TABLE "coding_repository" ADD COLUMN "github_source" jsonb;
ALTER TABLE "coding_repository" ADD COLUMN "snapshot" jsonb;
ALTER TABLE "coding_repository" ADD COLUMN "repository_references" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "task_attempt" ADD COLUMN "coding_changes" jsonb;
ALTER TABLE "github_connection" ADD CONSTRAINT "github_connection_owner_id_workspace_owner_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."workspace"("owner_id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "github_job" ADD CONSTRAINT "github_job_owned_connection_fk" FOREIGN KEY ("owner_id","connection_id") REFERENCES "public"."github_connection"("owner_id","id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "github_publication" ADD CONSTRAINT "publication_owned_task_fk" FOREIGN KEY ("owner_id","task_id") REFERENCES "public"."task"("owner_id","id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "github_publication" ADD CONSTRAINT "publication_owned_connection_fk" FOREIGN KEY ("owner_id","connection_id") REFERENCES "public"."github_connection"("owner_id","id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "github_publication" ADD CONSTRAINT "publication_owned_repository_fk" FOREIGN KEY ("owner_id","repository_id") REFERENCES "public"."coding_repository"("owner_id","id") ON DELETE cascade ON UPDATE no action;
CREATE UNIQUE INDEX "github_job_one_active" ON "github_job" USING btree ("connection_id") WHERE "github_job"."state" in ('queued','running');
CREATE UNIQUE INDEX "github_publication_active_task" ON "github_publication" USING btree ("task_id") WHERE "github_publication"."state" not in ('superseded','rejected','expired','blocked');
ALTER TABLE "coding_repository" ADD CONSTRAINT "coding_github_owned_connection_fk" FOREIGN KEY ("owner_id","github_connection_id") REFERENCES "public"."github_connection"("owner_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "coding_repository" ADD CONSTRAINT "coding_repository_policy" CHECK (length("coding_repository"."knowledge") <= 800 and ("coding_repository"."protected_plan" is null or "coding_repository"."protected_plan" in ('addition-v1','repository-v1')) and
    ("coding_repository"."protected_plan" is not distinct from 'repository-v1') = ("coding_repository"."verification_policy" is not null) and ("coding_repository"."github_connection_id" is null) = ("coding_repository"."github_source" is null) and
    ("coding_repository"."snapshot" is null or "coding_repository"."github_connection_id" is not null) and ("coding_repository"."protected_plan" is distinct from 'addition-v1' or not "coding_repository"."generic"));