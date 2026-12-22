-- Phase 0 "Trust" fixes (docs/plos_enhancement_V2.md). Additive only: every new
-- column is nullable or has a default, so the previous version keeps working.

-- D-34: monthly and yearly tasks keep their original day of the month.
-- Backup reminders (owner decision 22 Dec 2026): tasks PLOS creates, one per key.
ALTER TABLE "tasks" ADD COLUMN "repeat_day" SMALLINT,
ADD COLUMN "system_key" TEXT;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_repeat_day_check"
  CHECK ("repeat_day" IS NULL OR "repeat_day" BETWEEN 1 AND 31);
CREATE UNIQUE INDEX "tasks_user_id_system_key_key" ON "tasks"("user_id", "system_key");
UPDATE "tasks" SET "repeat_day" = EXTRACT(DAY FROM "due_date")
  WHERE "repeat_rule" IN ('MONTHLY', 'YEARLY') AND "due_date" IS NOT NULL AND "completed_at" IS NULL;

-- D-25: a key is claimed before the change runs, so its answer is empty at first.
ALTER TABLE "idempotency_keys" ALTER COLUMN "response_status" DROP NOT NULL,
ALTER COLUMN "response_body" DROP NOT NULL;

-- D-28: when the Android app was last known to be installed and signed in.
ALTER TABLE "push_subscriptions" ADD COLUMN "last_seen_at" TIMESTAMPTZ(3);
UPDATE "push_subscriptions" SET "last_seen_at" = "updated_at" WHERE "kind" = 'FCM';

-- D-31: doses before this moment were never expected.
ALTER TABLE "medications" ADD COLUMN "schedule_from" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
UPDATE "medications" SET "schedule_from" = "created_at";

-- D-21: an AI change to an approved memory waits for the owner; the old text is kept.
ALTER TYPE "MemoryStatus" ADD VALUE 'SUPERSEDED';
ALTER TABLE "ai_memories" ADD COLUMN "supersedes_id" TEXT;
CREATE INDEX "ai_memories_supersedes_id_idx" ON "ai_memories"("supersedes_id");
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_supersedes_id_fkey"
  FOREIGN KEY ("supersedes_id") REFERENCES "ai_memories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Blueprint §6.4: the original proposal stays readable after an edited approval.
ALTER TABLE "ai_actions" ADD COLUMN "proposed_payload" JSONB;