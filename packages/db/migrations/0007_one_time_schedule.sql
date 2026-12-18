ALTER TYPE "public"."task_event_kind" ADD VALUE 'scheduled';
ALTER TYPE "public"."task_state" ADD VALUE 'scheduled';
ALTER TABLE "task" DROP CONSTRAINT "task_attempt_bounds";
ALTER TABLE "task" ADD COLUMN "scheduled_for" timestamp with time zone;
ALTER TABLE "task" ADD COLUMN "schedule_zone" text;
CREATE INDEX "task_scheduled_idx" ON "task" USING btree ("available_at","id") WHERE "task"."scheduled_for" is not null and "task"."attempt_count" = 0;
ALTER TABLE "task" ADD CONSTRAINT "task_schedule_shape" CHECK ((("task"."scheduled_for" is null) = ("task"."schedule_zone" is null)) and ("task"."scheduled_for" is null or "task"."parent_id" is null) and ("task"."state"::text <> 'scheduled' or ("task"."scheduled_for" is not null and "task"."attempt_count" = 0)));
ALTER TABLE "task" ADD CONSTRAINT "task_attempt_bounds" CHECK (("task"."attempt_count" between 0 and 3) and (
    ("task"."state"::text in ('queued', 'awaiting_approval', 'scheduled') and "task"."attempt_count" < 3) or
    ("task"."state"::text = 'waiting_dependencies' and "task"."joining" and "task"."attempt_count" between 1 and 2) or
    ("task"."state" = 'retry_wait' and "task"."attempt_count" between 1 and 2) or
    ("task"."state" in ('running', 'cancel_requested', 'completed', 'failed') and "task"."attempt_count" > 0) or
    "task"."state" = 'cancelled'
  ));