CREATE TABLE "organization" (
  "id" uuid PRIMARY KEY,
  "name" text NOT NULL CHECK (char_length(btrim("name")) between 1 and 80),
  "owner_id" text NOT NULL REFERENCES "user"("id") ON DELETE restrict,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "organization_owner_idx" ON "organization"("owner_id","created_at");
ALTER TABLE "workspace" ADD COLUMN "organization_id" uuid UNIQUE REFERENCES "organization"("id") ON DELETE restrict;
ALTER TABLE "workspace" ADD COLUMN "personal_account_id" text GENERATED ALWAYS AS (case when "organization_id" is null then "owner_id" else null end) STORED;
ALTER TABLE "workspace" ADD FOREIGN KEY ("personal_account_id") REFERENCES "user"("id") ON DELETE cascade;
ALTER TABLE "workspace" ADD CONSTRAINT "workspace_principal" CHECK (case when "organization_id" is null then "owner_id" !~ '^org_[a-f0-9-]{36}$' else "owner_id" = 'org_' || "organization_id"::text end);
ALTER TABLE "workspace" DROP CONSTRAINT "workspace_owner_id_user_id_fk";
CREATE TABLE "organization_member" (
  "organization_id" uuid NOT NULL REFERENCES "organization"("id") ON DELETE cascade,
  "account_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade CHECK ("account_id" !~ '^org_[a-f0-9-]{36}$'),
  "role" text NOT NULL CHECK ("role" in ('admin','member')),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("organization_id","account_id")
);
CREATE INDEX "organization_member_account_idx" ON "organization_member"("account_id");
CREATE TABLE "organization_invite" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL REFERENCES "organization"("id") ON DELETE cascade,
  "invitee_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade CHECK ("invitee_id" !~ '^org_[a-f0-9-]{36}$'),
  "inviter_id" text NOT NULL REFERENCES "user"("id") ON DELETE restrict,
  "role" text NOT NULL CHECK ("role" in ('admin','member')),
  "state" text NOT NULL DEFAULT 'pending' CHECK ("state" in ('pending','accepted','revoked')),
  "expires_at" timestamptz NOT NULL DEFAULT (now()+interval '7 days'),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CHECK ("expires_at">"created_at")
);
CREATE UNIQUE INDEX "organization_invite_pending_idx" ON "organization_invite"("organization_id","invitee_id") WHERE "state"='pending';
CREATE INDEX "organization_invite_recipient_idx" ON "organization_invite"("invitee_id","state","expires_at");
CREATE TABLE "organization_audit" (
  "id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "organization_id" uuid NOT NULL REFERENCES "organization"("id") ON DELETE cascade,
  "actor_id" text REFERENCES "user"("id") ON DELETE set null,
  "target_id" text,
  "action" text NOT NULL CHECK ("action" in ('created','renamed','invited','accepted','cancelled','roleChanged','removed')),
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX "organization_audit_recent_idx" ON "organization_audit"("organization_id","id" DESC);
ALTER TABLE "user" ADD CONSTRAINT "user_human_principal" CHECK ("id" !~ '^org_[a-f0-9-]{36}$');
ALTER TABLE "task" ADD COLUMN "initiator_id" text REFERENCES "user"("id") ON DELETE restrict;
ALTER TABLE "conversation_turn" ADD COLUMN "initiator_id" text REFERENCES "user"("id") ON DELETE restrict;

CREATE FUNCTION workspace_actor_permits(scope_id text, actor_id text) RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  select case when w.organization_id is null then actor_id is null or w.personal_account_id=actor_id
  else actor_id is null or o.owner_id=actor_id or exists(select 1 from organization_member m where m.organization_id=o.id and m.account_id=actor_id) end
  from workspace w left join organization o on o.id=w.organization_id where w.owner_id=scope_id
$$;
