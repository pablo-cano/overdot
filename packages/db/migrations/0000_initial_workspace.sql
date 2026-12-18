CREATE TYPE "public"."conversation_locale" AS ENUM('en', 'es');
CREATE TYPE "public"."agent_provider" AS ENUM('deterministic', 'openai');
CREATE TYPE "public"."turn_state" AS ENUM('queued', 'running', 'completed', 'failed');
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_provider_id_account_id_unique" UNIQUE("provider_id","account_id")
);

CREATE TABLE "agent" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"name" text,
	"instructions" text DEFAULT '' NOT NULL,
	"provider" "agent_provider" DEFAULT 'deterministic' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_owner_id_id_unique" UNIQUE("owner_id","id"),
	CONSTRAINT "agent_name_length" CHECK ("agent"."name" is null or char_length("agent"."name") between 1 and 60),
	CONSTRAINT "agent_instructions_length" CHECK (char_length("agent"."instructions") <= 3000)
);

CREATE TABLE "conversation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"agent_id" uuid NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);

CREATE TABLE "conversation_turn" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"prompt" text NOT NULL,
	"locale" "conversation_locale" NOT NULL,
	"state" "turn_state" DEFAULT 'queued' NOT NULL,
	"reply" text DEFAULT '' NOT NULL,
	"word_count" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"lease_until" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "turn_prompt_length" CHECK (char_length("conversation_turn"."prompt") between 1 and 4000),
	CONSTRAINT "turn_reply_length" CHECK (char_length("conversation_turn"."reply") <= 12000),
	CONSTRAINT "turn_word_count" CHECK ("conversation_turn"."word_count" >= 0),
	CONSTRAINT "turn_state_timestamps" CHECK ((
    ("conversation_turn"."state" = 'queued' and "conversation_turn"."started_at" is null and "conversation_turn"."lease_until" is null and "conversation_turn"."finished_at" is null) or
    ("conversation_turn"."state" = 'running' and "conversation_turn"."started_at" is not null and "conversation_turn"."lease_until" > "conversation_turn"."started_at" and "conversation_turn"."lease_until" is not null and "conversation_turn"."finished_at" is null) or
    ("conversation_turn"."state" in ('completed', 'failed') and "conversation_turn"."started_at" is not null and "conversation_turn"."lease_until" is null and "conversation_turn"."finished_at" >= "conversation_turn"."started_at" and "conversation_turn"."finished_at" is not null)
  ))
);

CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);

CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "workspace" (
	"owner_id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "agent" ADD CONSTRAINT "agent_owner_id_workspace_owner_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."workspace"("owner_id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_owner_id_workspace_owner_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."workspace"("owner_id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_owned_agent_fk" FOREIGN KEY ("owner_id","agent_id") REFERENCES "public"."agent"("owner_id","id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "conversation_turn" ADD CONSTRAINT "conversation_turn_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "workspace" ADD CONSTRAINT "workspace_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "account_user_idx" ON "account" USING btree ("user_id");
CREATE UNIQUE INDEX "agent_default_per_owner" ON "agent" USING btree ("owner_id") WHERE "agent"."name" is null;
CREATE INDEX "conversation_owner_recent_idx" ON "conversation" USING btree ("owner_id","updated_at" DESC NULLS LAST,"id");
CREATE INDEX "session_user_idx" ON "session" USING btree ("user_id");
CREATE INDEX "turn_conversation_recent_idx" ON "conversation_turn" USING btree ("conversation_id","created_at" DESC NULLS LAST,"id");
CREATE INDEX "turn_queued_idx" ON "conversation_turn" USING btree ("created_at","id") WHERE "conversation_turn"."state" = 'queued';
CREATE INDEX "turn_lease_idx" ON "conversation_turn" USING btree ("lease_until") WHERE "conversation_turn"."state" = 'running';
CREATE UNIQUE INDEX "turn_one_active_per_conversation" ON "conversation_turn" USING btree ("conversation_id") WHERE "conversation_turn"."state" in ('queued', 'running');
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");