ALTER TABLE agent_evaluation ADD COLUMN skill_control boolean NOT NULL DEFAULT false;
ALTER TABLE agent_evaluation ADD COLUMN adjustments uuid[];
ALTER TABLE agent_evaluation ALTER COLUMN adjustments SET DEFAULT '{}';
