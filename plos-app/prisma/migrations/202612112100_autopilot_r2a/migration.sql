-- Autopilot R2a (Ideas #5–#7, PRD FR-GOL-04, FR-HAB-02, FR-PLN-11). Additive:
-- new proposal sources, and an optional schedule on habits.
ALTER TYPE "SourceType" ADD VALUE 'GOAL_PLAN';
ALTER TYPE "SourceType" ADD VALUE 'ROUTINE';

ALTER TABLE "habits" ADD COLUMN     "days_of_week" SMALLINT[] DEFAULT ARRAY[]::SMALLINT[],
ADD COLUMN     "time_min" SMALLINT;

-- CHECKs Prisma can't express (DATABASE §6.10).
ALTER TABLE "habits" ADD CONSTRAINT "habits_days_of_week_check"
  CHECK ("days_of_week" <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::SMALLINT[]);
ALTER TABLE "habits" ADD CONSTRAINT "habits_time_min_check"
  CHECK ("time_min" IS NULL OR "time_min" BETWEEN 0 AND 1439);
