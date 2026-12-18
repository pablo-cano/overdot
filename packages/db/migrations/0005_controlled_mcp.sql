CREATE TYPE "public"."mcp_discovery" AS ENUM('pending', 'ready', 'failed');
CREATE TYPE "public"."mcp_tool" AS ENUM('read_catalog', 'stage_review');
CREATE TYPE "public"."tool_approval" AS ENUM('not_required', 'pending', 'approved', 'rejected', 'expired', 'cancelled');
ALTER TYPE "public"."task_attempt_state" ADD VALUE 'suspended';
ALTER TYPE "public"."task_event_kind" ADD VALUE 'approval_requested';
ALTER TYPE "public"."task_event_kind" ADD VALUE 'approval_granted';
ALTER TYPE "public"."task_event_kind" ADD VALUE 'approval_rejected';
ALTER TYPE "public"."task_event_kind" ADD VALUE 'approval_expired';
ALTER TYPE "public"."task_failure" ADD VALUE 'tool_unavailable';
ALTER TYPE "public"."task_state" ADD VALUE 'awaiting_approval';
CREATE TABLE "agent_tool_grant" (
	"owner_id" text NOT NULL,
	"connection_id" uuid NOT NULL,
	"agent_id" uuid NOT NULL,
	"tool" "mcp_tool" NOT NULL,
	CONSTRAINT "agent_tool_grant_agent_id_connection_id_tool_pk" PRIMARY KEY("agent_id","connection_id","tool")
);

CREATE TABLE "mcp_connection" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"name" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"tools" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"discover_state" "mcp_discovery" DEFAULT 'pending' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "mcp_connection_owner_id_id_unique" UNIQUE("owner_id","id")
);

CREATE TABLE "tool_work" (
	"task_id" uuid PRIMARY KEY NOT NULL,
	"owner_id" text NOT NULL,
	"connection_id" uuid NOT NULL,
	"tool" "mcp_tool" NOT NULL,
	"parameters" jsonb NOT NULL,
	"fingerprint" text NOT NULL,
	"state" "tool_approval" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"proposed_by_attempt" integer,
	"expires_at" timestamp with time zone,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"executed_at" timestamp with time zone,
	"result" jsonb,
	CONSTRAINT "tool_work_fingerprint_unique" UNIQUE("fingerprint"),
	CONSTRAINT "tool_work_protection" CHECK ((("tool_work"."tool" = 'stage_review') = ("tool_work"."expires_at" is not null)) and (("tool_work"."tool" = 'read_catalog') = ("tool_work"."state" = 'not_required'))),
	CONSTRAINT "tool_work_decision" CHECK ((("tool_work"."state" in ('approved','rejected')) = ("tool_work"."decided_by" is not null)) and ("tool_work"."decided_by" is null or ("tool_work"."decided_at" is not null and "tool_work"."decided_by" = "tool_work"."owner_id"))),
	CONSTRAINT "tool_work_result" CHECK (("tool_work"."executed_at" is null) = ("tool_work"."result" is null))
);

ALTER TABLE "task" DROP CONSTRAINT "task_attempt_bounds";
ALTER TABLE "task_attempt" ADD COLUMN "catalog_result" jsonb;
ALTER TABLE "task" ADD COLUMN "catalog_connection" uuid;
ALTER TABLE "task" ADD COLUMN "review_connection" uuid;
ALTER TABLE "agent_tool_grant" ADD CONSTRAINT "grant_owned_connection_fk" FOREIGN KEY ("owner_id","connection_id") REFERENCES "public"."mcp_connection"("owner_id","id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "agent_tool_grant" ADD CONSTRAINT "grant_owned_agent_fk" FOREIGN KEY ("owner_id","agent_id") REFERENCES "public"."agent"("owner_id","id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "mcp_connection" ADD CONSTRAINT "mcp_connection_owner_id_workspace_owner_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."workspace"("owner_id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "task" ADD CONSTRAINT "task_owner_id_id_unique" UNIQUE("owner_id","id");
ALTER TABLE "tool_work" ADD CONSTRAINT "tool_work_owned_task_fk" FOREIGN KEY ("owner_id","task_id") REFERENCES "public"."task"("owner_id","id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "tool_work" ADD CONSTRAINT "tool_work_source_attempt_fk" FOREIGN KEY ("task_id","proposed_by_attempt") REFERENCES "public"."task_attempt"("task_id","number") ON DELETE no action ON UPDATE no action;
ALTER TABLE "tool_work" ADD CONSTRAINT "tool_work_owned_connection_fk" FOREIGN KEY ("owner_id","connection_id") REFERENCES "public"."mcp_connection"("owner_id","id") ON DELETE no action ON UPDATE no action;
CREATE INDEX "tool_work_owner_idx" ON "tool_work" USING btree ("owner_id","created_at" DESC NULLS LAST,"task_id" DESC NULLS LAST);
CREATE INDEX "tool_work_pending_idx" ON "tool_work" USING btree ("expires_at","task_id") WHERE "tool_work"."state" = 'pending';
ALTER TABLE "task" ADD CONSTRAINT "task_owned_catalog_fk" FOREIGN KEY ("owner_id","catalog_connection") REFERENCES "public"."mcp_connection"("owner_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "task" ADD CONSTRAINT "task_owned_review_fk" FOREIGN KEY ("owner_id","review_connection") REFERENCES "public"."mcp_connection"("owner_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "task" ADD CONSTRAINT "task_attempt_bounds" CHECK (("task"."attempt_count" between 0 and 3) and (
    ("task"."state"::text in ('queued', 'awaiting_approval') and "task"."attempt_count" < 3) or
    ("task"."state" = 'retry_wait' and "task"."attempt_count" between 1 and 2) or
    ("task"."state" in ('running', 'cancel_requested', 'completed', 'failed') and "task"."attempt_count" > 0) or
    "task"."state" = 'cancelled'
  ));