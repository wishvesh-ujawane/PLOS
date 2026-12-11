-- Success-criteria tracking (IMPLEMENTATION-PLAN 14.8, PRD §16). Facts the
-- app didn't keep: the first home-page open per day, the tasks shown in
-- Do now / Today (daily_rankings is overwritten and kept 30 days), and when a
-- pending memory was decided. Additive and nullable: older rows simply count
-- from this deploy on.
ALTER TABLE "daily_entries" ADD COLUMN     "board_opened_at" TIMESTAMPTZ(3),
ADD COLUMN     "suggested_task_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "ai_memories" ADD COLUMN     "decided_at" TIMESTAMPTZ(3);
