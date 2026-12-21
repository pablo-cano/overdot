CREATE TABLE atlas_run (
  id uuid PRIMARY KEY REFERENCES work_chain(id) ON DELETE CASCADE,
  owner_id text NOT NULL,
  project_id uuid NOT NULL,
  version integer NOT NULL CHECK (version>0),
  input jsonb NOT NULL CHECK (jsonb_array_length(input)=4),
  pdf boolean NOT NULL,
  UNIQUE(owner_id,version),
  FOREIGN KEY(owner_id,project_id) REFERENCES project(owner_id,id) ON DELETE CASCADE
);
