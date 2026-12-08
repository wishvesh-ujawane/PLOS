-- Phase 6.6: goals reshaped to DATABASE §6.15 (PD1: drop + create, no data kept).
-- category becomes pillar_id; measure columns added. business_kpi_id comes with Phase 9.

-- CreateEnum
CREATE TYPE "GoalMeasure" AS ENUM ('MANUAL', 'PLANNER_GOAL', 'BUSINESS_KPI', 'HABIT_STREAK', 'HEALTH_METRIC');

-- CreateEnum
CREATE TYPE "HealthMetric" AS ENUM ('SLEEP_HOURS', 'STEPS', 'WORKOUT_MIN', 'WEIGHT_KG', 'WATER_L');

-- DropForeignKey
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_goal_id_fkey";

-- DropForeignKey
ALTER TABLE "Goal" DROP CONSTRAINT "Goal_userId_fkey";

-- Tasks lose their link to the dropped v1 goals (PD1: no data kept).
UPDATE "tasks" SET "goal_id" = NULL WHERE "goal_id" IS NOT NULL;

-- DropTable
DROP TABLE "Goal";

-- DropEnum
DROP TYPE "GoalCategory";

-- CreateTable
CREATE TABLE "goals" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "pillar_id" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "horizon" "GoalHorizon" NOT NULL DEFAULT 'MEDIUM',
    "target_date" DATE,
    "measure" "GoalMeasure" NOT NULL DEFAULT 'MANUAL',
    "unit" TEXT,
    "target_value" DECIMAL(14,2),
    "current_value" DECIMAL(14,2),
    "progress" SMALLINT NOT NULL DEFAULT 0,
    "planner_goal_key" TEXT,
    "habit_id" TEXT,
    "health_metric" "HealthMetric",
    "milestones" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "completed_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "goals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "goals_active_idx" ON "goals"("user_id", "pillar_id") WHERE (archived_at IS NULL);

-- CreateIndex
CREATE INDEX "goals_habit_id_idx" ON "goals"("habit_id");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_pillar_id_fkey" FOREIGN KEY ("pillar_id") REFERENCES "pillars"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_habit_id_fkey" FOREIGN KEY ("habit_id") REFERENCES "habits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §6.15, §11.2).
ALTER TABLE "goals" ADD CONSTRAINT "goals_values_check" CHECK (("target_value" IS NULL OR "target_value" >= 0) AND ("current_value" IS NULL OR "current_value" >= 0));
ALTER TABLE "goals" ADD CONSTRAINT "goals_progress_check" CHECK ("progress" BETWEEN 0 AND 100);
-- The reference matching the measure is set and the others are NULL. BUSINESS_KPI is
-- added when the business_kpi_id column arrives (Phase 9).
ALTER TABLE "goals" ADD CONSTRAINT "goals_measure_check" CHECK (
  ("measure" = 'MANUAL' AND "planner_goal_key" IS NULL AND "habit_id" IS NULL AND "health_metric" IS NULL)
  OR ("measure" = 'PLANNER_GOAL' AND "planner_goal_key" IS NOT NULL AND "habit_id" IS NULL AND "health_metric" IS NULL)
  OR ("measure" = 'HABIT_STREAK' AND "habit_id" IS NOT NULL AND "planner_goal_key" IS NULL AND "health_metric" IS NULL)
  OR ("measure" = 'HEALTH_METRIC' AND "health_metric" IS NOT NULL AND "planner_goal_key" IS NULL AND "habit_id" IS NULL)
);

-- Security (DATABASE §14).
ALTER TABLE "goals" ENABLE ROW LEVEL SECURITY;