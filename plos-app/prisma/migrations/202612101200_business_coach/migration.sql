-- Phase 11.3: business coach and KPI-measured goals (PRD FR-BIZ-05, FR-GOL-01,
-- DATABASE §3, §6.15). COACH marks next steps proposed by a domain coach; they
-- always wait for approval (owner decision, 9 Dec 2026).

-- AlterEnum
ALTER TYPE "SourceType" ADD VALUE 'COACH';

-- AlterTable
ALTER TABLE "goals" ADD COLUMN     "business_kpi_id" TEXT;

-- CreateIndex
CREATE INDEX "goals_business_kpi_id_idx" ON "goals"("business_kpi_id");

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_business_kpi_id_fkey" FOREIGN KEY ("business_kpi_id") REFERENCES "business_kpis"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The measure's reference is set and the others are NULL (DATABASE §6.15), now with KPIs.
ALTER TABLE "goals" DROP CONSTRAINT "goals_measure_check";
ALTER TABLE "goals" ADD CONSTRAINT "goals_measure_check" CHECK (
  ("measure" = 'MANUAL' AND "planner_goal_key" IS NULL AND "habit_id" IS NULL AND "business_kpi_id" IS NULL AND "health_metric" IS NULL)
  OR ("measure" = 'PLANNER_GOAL' AND "planner_goal_key" IS NOT NULL AND "habit_id" IS NULL AND "business_kpi_id" IS NULL AND "health_metric" IS NULL)
  OR ("measure" = 'HABIT_STREAK' AND "habit_id" IS NOT NULL AND "planner_goal_key" IS NULL AND "business_kpi_id" IS NULL AND "health_metric" IS NULL)
  OR ("measure" = 'BUSINESS_KPI' AND "business_kpi_id" IS NOT NULL AND "planner_goal_key" IS NULL AND "habit_id" IS NULL AND "health_metric" IS NULL)
  OR ("measure" = 'HEALTH_METRIC' AND "health_metric" IS NOT NULL AND "planner_goal_key" IS NULL AND "habit_id" IS NULL AND "business_kpi_id" IS NULL)
);
