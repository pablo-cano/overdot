CREATE SCHEMA overdot_personal;
REVOKE ALL ON SCHEMA overdot_personal FROM PUBLIC;
CREATE TABLE overdot_personal.object_v1 (
  id uuid PRIMARY KEY,
  scope text NOT NULL CHECK (length(scope) = 64),
  digest text NOT NULL CHECK (length(digest) = 64),
  payload bytea NOT NULL CHECK (octet_length(payload) BETWEEN 1 AND 67108864)
);
