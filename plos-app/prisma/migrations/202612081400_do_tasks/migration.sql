-- Phase 6.1: tasks, subtasks and ranking feedback reshaped to DATABASE §6.8, §6.9, §9.7
-- (PD1: drop + create, no data kept). v1 SubTask keeps only project checklist items until 6.2.

-- CreateEnum
CREATE TYPE "TaskSource" AS ENUM ('MANUAL', 'AI', 'IMPORT', 'REVIEW');

-- CreateEnum
CREATE TYPE "RepeatRule" AS ENUM ('NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY');

-- CreateEnum
CREATE TYPE "FeedbackKind" AS ENUM ('SNOOZE', 'NOT_RELEVANT');

-- DropForeignKey
ALTER TABLE "Task" DROP CONSTRAINT "Task_userId_fkey";

-- DropForeignKey
ALTER TABLE "Task" DROP CONSTRAINT "Task_projectId_fkey";

-- DropForeignKey
ALTER TABLE "SubTask" DROP CONSTRAINT "SubTask_taskId_fkey";

-- DropForeignKey
ALTER TABLE "TimeBlock" DROP CONSTRAINT "TimeBlock_taskId_fkey";

-- DropIndex
DROP INDEX "SubTask_taskId_idx";

-- AlterTable
ALTER TABLE "SubTask" DROP COLUMN "taskId";

-- Time blocks lose their link to the dropped v1 tasks (PD1: no data kept).
UPDATE "TimeBlock" SET "taskId" = NULL WHERE "taskId" IS NOT NULL;

-- DropTable
DROP TABLE "Task";

-- CreateTable
CREATE TABLE "tasks" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "pillar_id" TEXT,
    "project_id" TEXT,
    "goal_id" TEXT,
    "person_id" TEXT,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "priority" "Priority" NOT NULL DEFAULT 'P3',
    "due_date" DATE,
    "planned_for" DATE,
    "estimate_min" SMALLINT,
    "repeat_rule" "RepeatRule" NOT NULL DEFAULT 'NONE',
    "completed_at" TIMESTAMPTZ(3),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "source" "TaskSource" NOT NULL DEFAULT 'MANUAL',
    "ai_action_id" TEXT,
    "undo_until" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subtasks" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "task_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "completed_at" TIMESTAMPTZ(3),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "subtasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ranking_feedback" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "candidate_key" TEXT NOT NULL,
    "kind" "FeedbackKind" NOT NULL,
    "until_date" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ranking_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tasks_open_due_idx" ON "tasks"("user_id", "due_date") WHERE (completed_at IS NULL);

-- CreateIndex
CREATE INDEX "tasks_open_planned_idx" ON "tasks"("user_id", "planned_for") WHERE (completed_at IS NULL);

-- CreateIndex
CREATE INDEX "tasks_done_idx" ON "tasks"("user_id", "completed_at" DESC) WHERE (completed_at IS NOT NULL);

-- CreateIndex
CREATE INDEX "tasks_project_id_idx" ON "tasks"("project_id");

-- CreateIndex
CREATE INDEX "tasks_goal_id_idx" ON "tasks"("goal_id");

-- CreateIndex
CREATE INDEX "tasks_pillar_id_idx" ON "tasks"("pillar_id");

-- CreateIndex
CREATE INDEX "tasks_person_id_idx" ON "tasks"("person_id");

-- CreateIndex
CREATE INDEX "tasks_ai_action_id_idx" ON "tasks"("ai_action_id");

-- CreateIndex
CREATE INDEX "subtasks_task_id_sort_order_idx" ON "subtasks"("task_id", "sort_order");

-- CreateIndex
CREATE INDEX "subtasks_user_id_idx" ON "subtasks"("user_id");

-- CreateIndex
CREATE INDEX "ranking_feedback_user_id_until_date_idx" ON "ranking_feedback"("user_id", "until_date");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_pillar_id_fkey" FOREIGN KEY ("pillar_id") REFERENCES "pillars"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "Goal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_ai_action_id_fkey" FOREIGN KEY ("ai_action_id") REFERENCES "ai_actions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subtasks" ADD CONSTRAINT "subtasks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subtasks" ADD CONSTRAINT "subtasks_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ranking_feedback" ADD CONSTRAINT "ranking_feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeBlock" ADD CONSTRAINT "TimeBlock_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §6.8, §11.2).
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_estimate_min_check" CHECK ("estimate_min" IS NULL OR "estimate_min" BETWEEN 1 AND 1440);
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_undo_needs_action_check" CHECK ("undo_until" IS NULL OR "ai_action_id" IS NOT NULL);

-- Security (DATABASE §14).
ALTER TABLE "tasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "subtasks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ranking_feedback" ENABLE ROW LEVEL SECURITY;
