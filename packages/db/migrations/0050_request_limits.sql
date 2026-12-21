ALTER TABLE agent
  ADD COLUMN request_limit integer CHECK (request_limit BETWEEN 0 AND 1000000),
  ADD COLUMN reserved_requests integer NOT NULL DEFAULT 0 CHECK (reserved_requests >= 0),
  ADD COLUMN budget_revision integer NOT NULL DEFAULT 0;
ALTER TABLE project
  ADD COLUMN request_limit integer CHECK (request_limit BETWEEN 0 AND 1000000),
  ADD COLUMN reserved_requests integer NOT NULL DEFAULT 0 CHECK (reserved_requests >= 0),
  ADD COLUMN budget_revision integer NOT NULL DEFAULT 0;
