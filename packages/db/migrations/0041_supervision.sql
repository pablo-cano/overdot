ALTER TABLE work_chain
 ADD COLUMN held boolean NOT NULL DEFAULT false,
 ADD COLUMN direction text NOT NULL DEFAULT '' CHECK (length(direction)<=4000),
 ADD COLUMN revision integer NOT NULL DEFAULT 0;
CREATE INDEX work_chain_decisions ON work_chain(owner_id, created_at) WHERE held OR status='waiting';
