CREATE TABLE evaluation_budget (
 owner_id text NOT NULL REFERENCES workspace(owner_id) ON DELETE CASCADE,
 suite uuid NOT NULL,
 parallelism integer NOT NULL CHECK (parallelism BETWEEN 1 AND 4),
 request_cap integer NOT NULL CHECK (request_cap BETWEEN 1 AND 48),
 requests integer NOT NULL DEFAULT 0 CHECK (requests BETWEEN 0 AND request_cap),
 PRIMARY KEY(owner_id,suite)
);
