ALTER TABLE "task" ADD COLUMN "attachment_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "task" ADD CONSTRAINT "task_attachment_scope" CHECK (jsonb_typeof("attachment_ids") = 'array' and jsonb_array_length("attachment_ids") <= 3 and ("attachment_ids" = '[]'::jsonb or
    (("project_id" is not null or "conversation_id" is not null) and "parent_id" is null and "coding_repository_id" is null and "coding_consent_id" is null and "scheduled_for" is null and not "search_web" and "research_urls" = '[]'::jsonb and "max_children" = 0 and "catalog_connection" is null and "review_connection" is null)));
ALTER TABLE "artifact" ADD CONSTRAINT "artifact_upload_formats" CHECK ("origin" <> 'upload' or "format" <> 'pdf') NOT VALID;
CREATE TABLE "artifact_deletion" (
  "id" uuid PRIMARY KEY,
  "requested_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX "artifact_deletion_age_idx" ON "artifact_deletion" ("requested_at");
CREATE FUNCTION "enqueue_artifact_deletion"() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  INSERT INTO public.artifact_deletion (id) VALUES (OLD.id) ON CONFLICT DO NOTHING;
  RETURN OLD;
END;
$$;
CREATE TRIGGER "artifact_delete_object" AFTER DELETE ON "artifact" FOR EACH ROW EXECUTE FUNCTION "enqueue_artifact_deletion"();
