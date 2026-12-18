CREATE OR REPLACE FUNCTION active_skill() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE is_archived boolean;
BEGIN
  SELECT s.archived INTO is_archived FROM workspace_skill s
  WHERE s.owner_id=NEW.owner_id AND s.id=NEW.skill_id FOR SHARE;
  IF is_archived THEN
    RAISE EXCEPTION 'Cannot assign an archived skill' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
