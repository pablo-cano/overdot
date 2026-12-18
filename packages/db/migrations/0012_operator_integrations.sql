ALTER TYPE "agent_provider" ADD VALUE 'anthropic';
ALTER TYPE "agent_provider" ADD VALUE 'google';
ALTER TYPE "agent_provider" ADD VALUE 'xai';
ALTER TYPE "reasoning_effort" ADD VALUE 'minimal' AFTER 'none';
ALTER TYPE "reasoning_effort" ADD VALUE 'max';

ALTER TABLE "agent" DROP CONSTRAINT "agent_model_scope", ADD CONSTRAINT "agent_model_scope" CHECK (("model" is null or "provider" <> 'deterministic') and ("reasoning_effort" is null or "model" is not null));
ALTER TABLE "conversation_turn" DROP CONSTRAINT "turn_model_scope", ADD CONSTRAINT "turn_model_scope" CHECK (("model" is null or "provider" <> 'deterministic') and ("reasoning_effort" is null or "model" is not null));
ALTER TABLE "conversation_turn" ADD COLUMN "model_requests" integer DEFAULT 0 NOT NULL, ADD COLUMN "usage" jsonb;
ALTER TABLE "conversation_turn" ADD CONSTRAINT "turn_model_budget" CHECK ("model_requests" between 0 and 2 and ("usage" is null or "model_requests" > 0));
ALTER TABLE "task" DROP CONSTRAINT "task_model_scope", ADD CONSTRAINT "task_model_scope" CHECK (("model" is null or "provider" <> 'deterministic') and ("reasoning_effort" is null or "model" is not null));
ALTER TABLE "task" DROP CONSTRAINT "task_knowledge_scope", ADD CONSTRAINT "task_knowledge_scope" CHECK (not "include_knowledge" or ("project_id" is not null and ("provider" <> 'deterministic' or "max_children" > 0 or "parent_id" is not null)));
ALTER TABLE "task" ADD CONSTRAINT "task_coding_provider" CHECK ("coding_repository_id" is null or "provider" in ('deterministic', 'openai'));

CREATE TABLE "github_onboarding" (
  "id" boolean PRIMARY KEY DEFAULT true,
  "state" text NOT NULL DEFAULT 'unchecked',
  "version" integer NOT NULL DEFAULT 0,
  "credential_present" boolean NOT NULL DEFAULT false,
  "inventory" jsonb,
  "preview" jsonb,
  "installation_id" bigint,
  "started_at" timestamp with time zone,
  "checked_at" timestamp with time zone,
  CONSTRAINT "github_onboarding_singleton" CHECK ("id")
);
