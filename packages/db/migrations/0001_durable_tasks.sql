CREATE TYPE "public"."task_attempt_state" AS ENUM('running', 'completed', 'failed', 'interrupted', 'cancelled');
CREATE TYPE "public"."task_event_kind" AS ENUM('queued', 'started', 'retry_scheduled', 'cancel_requested', 'cancelled', 'checkpoint_saved', 'completed', 'failed');
CREATE TYPE "public"."task_failure" AS ENUM('interrupted', 'execution_error', 'model_unavailable', 'deadline', 'output_limit', 'empty_output');
CREATE TYPE "public"."task_state" AS ENUM('queued', 'running', 'retry_wait', 'cancel_requested', 'completed', 'failed', 'cancelled');
CREATE TABLE "task_attempt" (
	"task_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"state" "task_attempt_state" DEFAULT 'running' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"dispatched_at" timestamp with time zone,
	"checkpoint_at" timestamp with time zone,
	"reply" text DEFAULT '' NOT NULL,
	"word_count" integer,
	"failure" "task_failure",
	CONSTRAINT "task_attempt_task_id_number_pk" PRIMARY KEY("task_id","number"),
	CONSTRAINT "task_attempt_number" CHECK ("task_attempt"."number" between 1 and 3),
	CONSTRAINT "task_attempt_reply_length" CHECK (char_length("task_attempt"."reply") <= 12000),
	CONSTRAINT "task_attempt_word_count" CHECK ("task_attempt"."word_count" >= 0),
	CONSTRAINT "task_attempt_checkpoint" CHECK ((
    ("task_attempt"."checkpoint_at" is null or ("task_attempt"."dispatched_at" is not null and length(btrim("task_attempt"."reply")) > 0)) and
    ("task_attempt"."state" <> 'completed' or "task_attempt"."checkpoint_at" is not null)
  )),
	CONSTRAINT "task_attempt_outcome" CHECK ((
    (("task_attempt"."state" = 'running') = ("task_attempt"."finished_at" is null)) and
    (("task_attempt"."state" in ('failed', 'interrupted')) = ("task_attempt"."failure" is not null))
  ))
);

CREATE TABLE "task_event" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "task_event_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"task_id" uuid NOT NULL,
	"kind" "task_event_kind" NOT NULL,
	"attempt_number" integer,
	"failure" "task_failure",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "task" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"request_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"agent_name" text,
	"provider" "agent_provider" NOT NULL,
	"instructions" text NOT NULL,
	"locale" "conversation_locale" NOT NULL,
	"title" text NOT NULL,
	"objective" text NOT NULL,
	"state" "task_state" DEFAULT 'queued' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"lease_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "task_owner_request_unique" UNIQUE("owner_id","request_id"),
	CONSTRAINT "task_objective_length" CHECK (char_length("task"."objective") between 1 and 4000),
	CONSTRAINT "task_attempt_bounds" CHECK (("task"."attempt_count" between 0 and 3) and (
    ("task"."state" = 'queued' and "task"."attempt_count" = 0) or
    ("task"."state" = 'retry_wait' and "task"."attempt_count" between 1 and 2) or
    ("task"."state" in ('running', 'cancel_requested', 'completed', 'failed') and "task"."attempt_count" > 0) or
    "task"."state" = 'cancelled'
  )),
	CONSTRAINT "task_state_timestamps" CHECK ((
    (("task"."state" in ('running', 'cancel_requested')) = ("task"."lease_until" is not null)) and
    (("task"."state" in ('completed', 'failed', 'cancelled')) = ("task"."finished_at" is not null))
  ))
);

ALTER TABLE "task_attempt" ADD CONSTRAINT "task_attempt_task_id_task_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."task"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "task_event" ADD CONSTRAINT "task_event_task_id_task_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."task"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "task_event" ADD CONSTRAINT "task_event_attempt_fk" FOREIGN KEY ("task_id","attempt_number") REFERENCES "public"."task_attempt"("task_id","number") ON DELETE no action ON UPDATE no action;
ALTER TABLE "task" ADD CONSTRAINT "task_owner_id_workspace_owner_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."workspace"("owner_id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "task" ADD CONSTRAINT "task_owned_agent_fk" FOREIGN KEY ("owner_id","agent_id") REFERENCES "public"."agent"("owner_id","id") ON DELETE no action ON UPDATE no action;
CREATE INDEX "task_event_timeline_idx" ON "task_event" USING btree ("task_id","id");
CREATE INDEX "task_owner_created_idx" ON "task" USING btree ("owner_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);
CREATE INDEX "task_available_idx" ON "task" USING btree ("available_at","created_at","id") WHERE "task"."state" in ('queued', 'retry_wait');
CREATE INDEX "task_expired_idx" ON "task" USING btree ("lease_until","id") WHERE "task"."state" in ('running', 'cancel_requested');