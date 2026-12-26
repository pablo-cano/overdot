CREATE TABLE external_app (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 actor text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, label text NOT NULL,
 digest text UNIQUE, grants jsonb NOT NULL, expires timestamptz NOT NULL,
 window_at timestamptz NOT NULL DEFAULT now(), calls integer NOT NULL DEFAULT 0, revoked timestamptz
);
--> statement-breakpoint
CREATE INDEX external_owner ON external_app(owner_id,actor);
--> statement-breakpoint
CREATE TABLE external_action(
 app uuid NOT NULL REFERENCES external_app(id) ON DELETE CASCADE, nonce uuid NOT NULL, operation text NOT NULL,
 digest text NOT NULL, resource uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(app,nonce)
);
--> statement-breakpoint
CREATE INDEX external_resource ON external_action(app,resource);
--> statement-breakpoint
CREATE TABLE external_audit(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, app uuid NOT NULL REFERENCES external_app(id) ON DELETE CASCADE,
 operation text NOT NULL, status integer NOT NULL, at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX external_recent ON external_audit(app,id DESC);
