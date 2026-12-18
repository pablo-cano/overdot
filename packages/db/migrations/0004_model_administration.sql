CREATE TYPE "public"."model_connection_state" AS ENUM('unchecked', 'ready', 'noCredential', 'authentication', 'rateLimited', 'unavailable');
CREATE TABLE "local_operator" (
	"account_id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "model_grant" (
	"account_id" text NOT NULL,
	"model_id" text NOT NULL,
	CONSTRAINT "model_grant_account_id_model_id_pk" PRIMARY KEY("account_id","model_id")
);

CREATE TABLE "model_provider" (
	"id" "agent_provider" PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"default_model" text,
	"connection" "model_connection_state" DEFAULT 'unchecked' NOT NULL,
	"credential_present" boolean DEFAULT false NOT NULL,
	"checked_at" timestamp with time zone,
	"requested" integer DEFAULT 0 NOT NULL,
	"processed" integer DEFAULT 0 NOT NULL
);

CREATE TABLE "operator_event" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "operator_event_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"detail" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "provider_model" (
	"id" text PRIMARY KEY NOT NULL,
	"provider" "agent_provider" NOT NULL,
	"discovered" boolean DEFAULT false NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"efforts" jsonb DEFAULT '[]'::jsonb NOT NULL
);

ALTER TABLE "agent" ADD COLUMN "description" text DEFAULT '' NOT NULL;
ALTER TABLE "conversation_turn" ADD COLUMN "provider" "agent_provider" DEFAULT 'deterministic' NOT NULL;
ALTER TABLE "conversation_turn" ADD COLUMN "model" text;
ALTER TABLE "conversation_turn" ADD COLUMN "reasoning_effort" "reasoning_effort";
ALTER TABLE "conversation_turn" ADD COLUMN "instructions" text DEFAULT '' NOT NULL;
ALTER TABLE "workspace" ADD COLUMN "preferred_model" text;
ALTER TABLE "workspace" ADD COLUMN "preferred_effort" "reasoning_effort";
ALTER TABLE "local_operator" ADD CONSTRAINT "local_operator_account_id_user_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;
ALTER TABLE "model_grant" ADD CONSTRAINT "model_grant_account_id_user_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "model_grant" ADD CONSTRAINT "model_grant_model_id_provider_model_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."provider_model"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "operator_event" ADD CONSTRAINT "operator_event_actor_user_id_fk" FOREIGN KEY ("actor") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;
ALTER TABLE "provider_model" ADD CONSTRAINT "provider_model_provider_model_provider_id_fk" FOREIGN KEY ("provider") REFERENCES "public"."model_provider"("id") ON DELETE no action ON UPDATE no action;
UPDATE "conversation_turn" AS turn
SET "provider" = agent."provider", "model" = agent."model", "reasoning_effort" = agent."reasoning_effort", "instructions" = agent."instructions"
FROM "conversation" AS conversation
JOIN "agent" AS agent ON agent."id" = conversation."agent_id" AND agent."owner_id" = conversation."owner_id"
WHERE turn."conversation_id" = conversation."id";
ALTER TABLE "conversation_turn" ADD CONSTRAINT "turn_model_scope" CHECK (("conversation_turn"."model" is null or "conversation_turn"."provider" is not distinct from 'openai') and ("conversation_turn"."reasoning_effort" is null or "conversation_turn"."model" is not null));