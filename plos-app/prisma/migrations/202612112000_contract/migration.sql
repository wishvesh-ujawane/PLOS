-- Phase 14.1 contract migration (PD1, DATABASE §17.1): after it, the schema
-- equals DATABASE.md. The code stopped using these columns in earlier
-- releases, but an older build's Prisma client still selects them, so this
-- runs only after the matching build is live (RUNBOOK §6).

-- F7 moved goal milestones to goal_criteria (202612101600_goal_criteria).
ALTER TABLE "goals" DROP COLUMN "milestones";

-- PRD D5: the per-user AI provider choice was never read in v2.
ALTER TABLE "users" DROP COLUMN "ai_provider";

-- The developer backlog (PRD D7) still had its v1 shape. Renamed, not
-- re-created, so its rows survive; v1 timestamps were written in UTC.
ALTER TABLE "BacklogItem" RENAME TO "backlog_items";
ALTER TABLE "backlog_items" RENAME COLUMN "userId" TO "user_id";
ALTER TABLE "backlog_items" RENAME COLUMN "sourceText" TO "source_text";
ALTER TABLE "backlog_items" RENAME COLUMN "pickedAt" TO "picked_at";
ALTER TABLE "backlog_items" RENAME COLUMN "shippedAt" TO "shipped_at";
ALTER TABLE "backlog_items" RENAME COLUMN "createdAt" TO "created_at";
ALTER TABLE "backlog_items" RENAME COLUMN "updatedAt" TO "updated_at";
ALTER TABLE "backlog_items"
  ALTER COLUMN "picked_at" TYPE TIMESTAMPTZ(3) USING "picked_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "shipped_at" TYPE TIMESTAMPTZ(3) USING "shipped_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "created_at" TYPE TIMESTAMPTZ(3) USING "created_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "updated_at" TYPE TIMESTAMPTZ(3) USING "updated_at" AT TIME ZONE 'UTC';
ALTER TABLE "backlog_items" RENAME CONSTRAINT "BacklogItem_pkey" TO "backlog_items_pkey";
ALTER TABLE "backlog_items" RENAME CONSTRAINT "BacklogItem_userId_fkey" TO "backlog_items_user_id_fkey";
ALTER INDEX "BacklogItem_userId_status_idx" RENAME TO "backlog_items_user_id_status_idx";
ALTER INDEX "BacklogItem_userId_createdAt_idx" RENAME TO "backlog_items_user_id_created_at_idx";
