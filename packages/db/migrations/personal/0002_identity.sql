CREATE TABLE overdot_personal.identity_v1 (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  installation uuid NOT NULL UNIQUE,
  creator_digest text NOT NULL CHECK (length(creator_digest) = 64)
);
