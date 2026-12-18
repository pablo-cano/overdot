CREATE TABLE workspace_capability (
  owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE cascade,
  capability text NOT NULL CHECK (capability in ('model_request','search_query','public_source','artifact_bytes','generated_document')),
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  allowance bigint NOT NULL CHECK (allowance>=0),
  used bigint NOT NULL DEFAULT 0 CHECK (used>=0),
  PRIMARY KEY(owner_id,capability),
  CHECK (period_end>period_start)
);
CREATE TABLE workspace_debit (
  owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE cascade,
  capability text NOT NULL,
  identity text NOT NULL CHECK (char_length(identity) between 1 and 160),
  amount bigint NOT NULL CHECK (amount>0),
  period_start timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(owner_id,capability,identity)
);
CREATE FUNCTION debit_workspace_capability(scope text, operation text, event_id text, units bigint) RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  entitlement workspace_capability%ROWTYPE;
  previous workspace_debit%ROWTYPE;
BEGIN
  IF units IS NULL OR units<=0 THEN RETURN false; END IF;
  SELECT * INTO entitlement FROM workspace_capability WHERE owner_id=scope AND capability=operation FOR UPDATE;
  IF NOT FOUND OR NOT (statement_timestamp()>=entitlement.period_start AND statement_timestamp()<entitlement.period_end) THEN RETURN false; END IF;
  SELECT * INTO previous FROM workspace_debit WHERE owner_id=scope AND capability=operation AND identity=event_id;
  IF FOUND THEN RETURN previous.amount=units AND previous.period_start=entitlement.period_start; END IF;
  IF entitlement.used>entitlement.allowance OR units>entitlement.allowance-entitlement.used THEN RETURN false; END IF;
  INSERT INTO workspace_debit(owner_id,capability,identity,amount,period_start) VALUES(scope,operation,event_id,units,entitlement.period_start);
  UPDATE workspace_capability SET used=used+units WHERE owner_id=scope AND capability=operation;
  RETURN true;
END;
$$;
CREATE TABLE workspace_usage (
  identity text NOT NULL CHECK (char_length(identity) between 1 and 160),
  metric text NOT NULL CHECK (metric in ('model_request','input_tokens','output_tokens','cached_input_tokens','reasoning_tokens','worker_ms','coding_ms','tool_admission','search_query','source_fetch','artifact_received_bytes','artifact_removed_bytes','deliverable')),
  owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE cascade,
  account_id text REFERENCES "user"(id) ON DELETE set null,
  organization_id uuid REFERENCES organization(id) ON DELETE cascade,
  agent_id uuid,
  task_id uuid,
  turn_id uuid,
  attempt integer,
  provider text,
  model text,
  observed_at timestamptz NOT NULL,
  amount bigint NOT NULL CHECK (amount>=0),
  quality text NOT NULL CHECK (quality in ('reserved','observed','provider_reported')),
  PRIMARY KEY(identity,metric),
  CHECK ((task_id is null or turn_id is null) AND (attempt is null or task_id is not null))
);
CREATE INDEX workspace_usage_period_idx ON workspace_usage(owner_id,observed_at,metric);
ALTER TABLE artifact ADD COLUMN uploader_id text REFERENCES "user"(id) ON DELETE set null;
ALTER TABLE artifact_deletion ADD COLUMN owner_id text;
CREATE OR REPLACE FUNCTION enqueue_artifact_deletion() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO public.artifact_deletion(id,owner_id) VALUES(OLD.id,OLD.owner_id) ON CONFLICT DO NOTHING;
  RETURN OLD;
END;
$$;
