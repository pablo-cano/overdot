CREATE TABLE paired_device(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 actor text NOT NULL, label text NOT NULL, pairing text UNIQUE, digest text UNIQUE,
 expires timestamptz NOT NULL DEFAULT now()+interval '5 minutes', seen timestamptz, revoked timestamptz,
 UNIQUE(owner_id,id)
);
--> statement-breakpoint
CREATE TABLE device_review(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id text NOT NULL, device uuid NOT NULL, actor text NOT NULL,
 task_id uuid NOT NULL REFERENCES task(id) ON DELETE CASCADE, chain_id uuid NOT NULL REFERENCES work_chain(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(), claimed timestamptz, finished timestamptz, cancelled_by text,
 result jsonb, FOREIGN KEY(owner_id,device) REFERENCES paired_device(owner_id,id) ON DELETE CASCADE,
 UNIQUE(chain_id,task_id)
);
--> statement-breakpoint
CREATE INDEX device_activity ON device_review(device,created_at);
