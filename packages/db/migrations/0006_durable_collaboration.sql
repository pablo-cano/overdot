ALTER TYPE "public"."task_event_kind" ADD VALUE 'delegated';
ALTER TYPE "public"."task_event_kind" ADD VALUE 'waiting_dependencies';
ALTER TYPE "public"."task_event_kind" ADD VALUE 'dependencies_ready';
ALTER TYPE "public"."task_event_kind" ADD VALUE 'execution_expired';
ALTER TYPE "public"."task_failure" ADD VALUE 'delegation_denied';
ALTER TYPE "public"."task_failure" ADD VALUE 'execution_budget';
ALTER TYPE "public"."task_state" ADD VALUE 'waiting_dependencies';
CREATE TABLE "agent_collaborator" (
	"owner_id" text NOT NULL,
	"agent_id" uuid NOT NULL,
	"collaborator_id" uuid NOT NULL,
	CONSTRAINT "agent_collaborator_agent_id_collaborator_id_pk" PRIMARY KEY("agent_id","collaborator_id"),
	CONSTRAINT "collaborator_no_self" CHECK ("agent_collaborator"."agent_id" <> "agent_collaborator"."collaborator_id")
);

ALTER TABLE "task" DROP CONSTRAINT "task_knowledge_scope";
ALTER TABLE "task" DROP CONSTRAINT "task_attempt_bounds";
ALTER TABLE "agent" ADD COLUMN "accept_delegation" boolean DEFAULT false NOT NULL;
ALTER TABLE "agent" ADD COLUMN "knowledge_access" boolean DEFAULT true NOT NULL;
ALTER TABLE "agent" ADD COLUMN "max_children" integer DEFAULT 0 NOT NULL;
ALTER TABLE "agent" ADD COLUMN "tool_limit" integer DEFAULT 6 NOT NULL;
ALTER TABLE "task_attempt" ADD COLUMN "model_requests" integer DEFAULT 0 NOT NULL;
ALTER TABLE "task_attempt" ADD COLUMN "usage" jsonb;
ALTER TABLE "task" ADD COLUMN "parent_id" uuid;
ALTER TABLE "task" ADD COLUMN "conversation_id" uuid;
ALTER TABLE "task" ADD COLUMN "collaborators" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "task" ADD COLUMN "max_children" integer DEFAULT 0 NOT NULL;
ALTER TABLE "task" ADD COLUMN "joining" boolean DEFAULT false NOT NULL;
ALTER TABLE "task" ADD COLUMN "tool_limit" integer DEFAULT 6 NOT NULL;
ALTER TABLE "task" ADD COLUMN "tool_uses" integer DEFAULT 0 NOT NULL;
ALTER TABLE "task" ADD COLUMN "deadline_at" timestamp with time zone;
ALTER TABLE "agent_collaborator" ADD CONSTRAINT "collaborator_owned_source_fk" FOREIGN KEY ("owner_id","agent_id") REFERENCES "public"."agent"("owner_id","id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "agent_collaborator" ADD CONSTRAINT "collaborator_owned_target_fk" FOREIGN KEY ("owner_id","collaborator_id") REFERENCES "public"."agent"("owner_id","id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "task" ADD CONSTRAINT "task_owned_parent_fk" FOREIGN KEY ("owner_id","parent_id") REFERENCES "public"."task"("owner_id","id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_owner_id_unique" UNIQUE("owner_id","id");
ALTER TABLE "task" ADD CONSTRAINT "task_owned_conversation_fk" FOREIGN KEY ("owner_id","conversation_id") REFERENCES "public"."conversation"("owner_id","id") ON DELETE no action ON UPDATE no action;
CREATE UNIQUE INDEX "task_one_child_per_agent_idx" ON "task" USING btree ("parent_id","agent_id") WHERE "task"."parent_id" is not null;
CREATE INDEX "task_conversation_idx" ON "task" USING btree ("conversation_id","created_at" DESC NULLS LAST) WHERE "task"."conversation_id" is not null;
CREATE INDEX "task_tree_deadline_idx" ON "task" USING btree ("deadline_at") WHERE "task"."deadline_at" is not null and "task"."parent_id" is null;
ALTER TABLE "agent" ADD CONSTRAINT "agent_execution_limits" CHECK ("agent"."max_children" between 0 and 4 and "agent"."tool_limit" between 1 and 8);
ALTER TABLE "task_attempt" ADD CONSTRAINT "task_attempt_model_requests" CHECK ("task_attempt"."model_requests" between 0 and 2);
ALTER TABLE "task" ADD CONSTRAINT "task_execution_limits" CHECK ("task"."max_children" between 0 and 4 and "task"."tool_limit" between 1 and 8 and "task"."tool_uses" between 0 and "task"."tool_limit");
ALTER TABLE "task" ADD CONSTRAINT "task_delegation_scope" CHECK (("task"."parent_id" is null or ("task"."parent_id" <> "task"."id" and "task"."max_children" = 0 and "task"."conversation_id" is null and "task"."deadline_at" is not null)) and (not "task"."joining" or ("task"."parent_id" is null and "task"."max_children" > 0)));
ALTER TABLE "task" ADD CONSTRAINT "task_knowledge_scope" CHECK (not "task"."include_knowledge" or ("task"."project_id" is not null and ("task"."provider" = 'openai' or "task"."max_children" > 0 or "task"."parent_id" is not null)));
ALTER TABLE "task" ADD CONSTRAINT "task_attempt_bounds" CHECK (("task"."attempt_count" between 0 and 3) and (
    ("task"."state"::text in ('queued', 'awaiting_approval') and "task"."attempt_count" < 3) or
    ("task"."state"::text = 'waiting_dependencies' and "task"."joining" and "task"."attempt_count" between 1 and 2) or
    ("task"."state" = 'retry_wait' and "task"."attempt_count" between 1 and 2) or
    ("task"."state" in ('running', 'cancel_requested', 'completed', 'failed') and "task"."attempt_count" > 0) or
    "task"."state" = 'cancelled'
  ));