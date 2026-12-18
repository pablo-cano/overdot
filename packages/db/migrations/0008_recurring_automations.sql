CREATE TYPE "public"."occurrence_outcome" AS ENUM('enqueued', 'missed', 'blocked', 'busy');
CREATE TABLE "automation_occurrence" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"automation_id" uuid NOT NULL,
	"key" text NOT NULL,
	"due_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"task_id" uuid,
	"outcome" "occurrence_outcome" NOT NULL,
	CONSTRAINT "automation_occurrence_task_id_unique" UNIQUE("task_id"),
	CONSTRAINT "automation_occurrence_automation_id_key_unique" UNIQUE("automation_id","key"),
	CONSTRAINT "occurrence_task_shape" CHECK (("automation_occurrence"."task_id" is not null) = ("automation_occurrence"."outcome" = 'enqueued'))
);

CREATE TABLE "automation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"request_id" uuid NOT NULL,
	"signature" text NOT NULL,
	"name" text NOT NULL,
	"agent_id" uuid NOT NULL,
	"project_id" uuid,
	"include_knowledge" boolean DEFAULT false NOT NULL,
	"objective" text NOT NULL,
	"locale" "conversation_locale" NOT NULL,
	"time_zone" text NOT NULL,
	"rule" jsonb NOT NULL,
	"missed" jsonb NOT NULL,
	"max_runs" integer NOT NULL,
	"max_children" integer NOT NULL,
	"tool_limit" integer NOT NULL,
	"emitted" integer DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"enabled" boolean NOT NULL,
	"anchor_at" timestamp with time zone NOT NULL,
	"next_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	CONSTRAINT "automation_owner_id_id_unique" UNIQUE("owner_id","id"),
	CONSTRAINT "automation_owner_id_request_id_unique" UNIQUE("owner_id","request_id"),
	CONSTRAINT "automation_scope" CHECK (not "automation"."include_knowledge" or "automation"."project_id" is not null),
	CONSTRAINT "automation_limits" CHECK ("automation"."max_runs" between 1 and 100 and "automation"."emitted" between 0 and "automation"."max_runs" and "automation"."tool_limit" between 1 and 8 and "automation"."max_children" between 0 and 4),
	CONSTRAINT "automation_active_cursor" CHECK (("automation"."next_at" is not null) = ("automation"."enabled" and "automation"."cancelled_at" is null and "automation"."emitted" < "automation"."max_runs") and ("automation"."cancelled_at" is null or not "automation"."enabled"))
);

ALTER TABLE "automation_occurrence" ADD CONSTRAINT "occurrence_owned_automation_fk" FOREIGN KEY ("owner_id","automation_id") REFERENCES "public"."automation"("owner_id","id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "automation_occurrence" ADD CONSTRAINT "occurrence_owned_task_fk" FOREIGN KEY ("owner_id","task_id") REFERENCES "public"."task"("owner_id","id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "automation" ADD CONSTRAINT "automation_owner_id_workspace_owner_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."workspace"("owner_id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "automation" ADD CONSTRAINT "automation_owned_agent_fk" FOREIGN KEY ("owner_id","agent_id") REFERENCES "public"."agent"("owner_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "automation" ADD CONSTRAINT "automation_owned_project_fk" FOREIGN KEY ("owner_id","project_id") REFERENCES "public"."project"("owner_id","id") ON DELETE no action ON UPDATE no action;
CREATE INDEX "occurrence_recent_idx" ON "automation_occurrence" USING btree ("automation_id","created_at" DESC NULLS LAST,"id");
CREATE INDEX "automation_due_idx" ON "automation" USING btree ("next_at","id") WHERE "automation"."next_at" is not null;