CREATE TABLE "coding_profile" (
	"agent_id" uuid PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"repository_id" uuid NOT NULL,
	"budget" jsonb NOT NULL
);

CREATE TABLE "coding_model_request" (
	"task_id" uuid NOT NULL,
	"attempt" integer NOT NULL,
	"sequence" integer NOT NULL,
	"reserved" integer NOT NULL,
	"usage" jsonb,
	"state" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "coding_model_request_task_id_attempt_sequence_pk" PRIMARY KEY("task_id","attempt","sequence"),
	CONSTRAINT "coding_request_bounds" CHECK ("coding_model_request"."sequence" between 1 and 5 and "coding_model_request"."reserved" > 0 and "coding_model_request"."state" in ('dispatched','reported','uncertain','rejected'))
);

ALTER TABLE "task" DROP CONSTRAINT "task_coding_boundary";
ALTER TABLE "coding_repository" ADD COLUMN "protected_plan" text;
ALTER TABLE "coding_repository" ADD COLUMN "knowledge" text DEFAULT '' NOT NULL;
ALTER TABLE "coding_repository" ADD COLUMN "generic" boolean DEFAULT false NOT NULL;
ALTER TABLE "task_attempt" ADD COLUMN "coding_evidence" jsonb;
ALTER TABLE "task" ADD COLUMN "coding_consent_id" uuid;
ALTER TABLE "task" ADD COLUMN "coding_consent_agent_id" uuid;
ALTER TABLE "task" ADD COLUMN "include_repository_knowledge" boolean DEFAULT false NOT NULL;
ALTER TABLE "task" ADD COLUMN "coding_budget" jsonb;
ALTER TABLE "coding_profile" ADD CONSTRAINT "profile_owned_agent_fk" FOREIGN KEY ("owner_id","agent_id") REFERENCES "public"."agent"("owner_id","id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "coding_profile" ADD CONSTRAINT "profile_owned_repository_fk" FOREIGN KEY ("owner_id","repository_id") REFERENCES "public"."coding_repository"("owner_id","id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "coding_model_request" ADD CONSTRAINT "coding_request_attempt_fk" FOREIGN KEY ("task_id","attempt") REFERENCES "public"."task_attempt"("task_id","number") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "task" ADD CONSTRAINT "task_owned_coding_consent_fk" FOREIGN KEY ("owner_id","coding_consent_id") REFERENCES "public"."coding_repository"("owner_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "task" ADD CONSTRAINT "task_owned_coding_consent_agent_fk" FOREIGN KEY ("owner_id","coding_consent_agent_id") REFERENCES "public"."agent"("owner_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "coding_repository" ADD CONSTRAINT "coding_repository_policy" CHECK (length("coding_repository"."knowledge") <= 800 and ("coding_repository"."protected_plan" is null or ("coding_repository"."protected_plan" = 'addition-v1' and not "coding_repository"."generic")));
ALTER TABLE "task" ADD CONSTRAINT "task_coding_boundary" CHECK (("task"."coding_budget" is null or "task"."coding_repository_id" is not null) and (("task"."coding_consent_id" is null) = ("task"."coding_consent_agent_id" is null)) and
    ("task"."coding_consent_id" is null or ("task"."coding_repository_id" is null and "task"."parent_id" is null and "task"."scheduled_for" is null and "task"."conversation_id" is null and "task"."max_children" > 0)) and
    (not "task"."include_repository_knowledge" or "task"."coding_budget" is not null or "task"."coding_consent_id" is not null) and
    ("task"."coding_repository_id" is null or ((("task"."provider" = 'deterministic' and "task"."parent_id" is null and "task"."project_id" is null) or "task"."coding_budget" is not null) and
      not "task"."include_knowledge" and "task"."conversation_id" is null and "task"."scheduled_for" is null and "task"."max_children" = 0 and "task"."catalog_connection" is null and "task"."review_connection" is null)));