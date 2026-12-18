ALTER TABLE "artifact" DROP CONSTRAINT "artifact_upload_formats";
CREATE TABLE "artifact_pdf" (
  "artifact_id" uuid PRIMARY KEY REFERENCES "artifact" ("id") ON DELETE cascade,
  "page_count" integer NOT NULL CHECK ("page_count" between 1 and 32),
  "status" text NOT NULL CHECK ("status" in ('text','noText')),
  "image_pages" integer NOT NULL CHECK ("image_pages" between 0 and "page_count")
);
CREATE TABLE "artifact_pdf_page" (
  "artifact_id" uuid NOT NULL REFERENCES "artifact_pdf" ("artifact_id") ON DELETE cascade,
  "number" integer NOT NULL CHECK ("number" between 1 and 32),
  "text" text NOT NULL CHECK (char_length("text") <= 8000),
  "image_only" boolean NOT NULL CHECK (not "image_only" or "text" = ''),
  PRIMARY KEY ("artifact_id", "number")
);
CREATE INDEX "artifact_pdf_search_idx" ON "artifact_pdf_page" USING gin (to_tsvector('simple'::regconfig,"text"));
