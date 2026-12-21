ALTER TABLE parallel_work ADD COLUMN incomplete boolean NOT NULL DEFAULT false;
ALTER TABLE parallel_work ADD CONSTRAINT incomplete_review CHECK (NOT incomplete OR review IS NOT NULL);
