ALTER TABLE work_chain ADD COLUMN replay_of uuid REFERENCES work_chain(id) ON DELETE SET NULL,
 ADD COLUMN replay_step integer CHECK (replay_step BETWEEN 2 AND 8),
 ADD COLUMN previous_prompt text;
