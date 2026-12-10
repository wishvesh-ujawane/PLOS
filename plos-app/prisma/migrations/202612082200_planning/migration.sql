-- Phase 7.2: planning rebuilt per DATABASE §6.16–6.17 (PD1: drop + create, no v1 data kept).
-- v1 TimeBlock, TimeBlockTemplate (JSON slots) and DailyPlan are replaced by template_blocks,
-- time_blocks and daily_entries' planning columns. users.work_mode gives way to work_mode_by_weekday.
-- DropForeignKey
ALTER TABLE "DailyPlan" DROP CONSTRAINT "DailyPlan_userId_fkey";

-- DropForeignKey
ALTER TABLE "TimeBlock" DROP CONSTRAINT "TimeBlock_userId_fkey";

-- DropForeignKey
ALTER TABLE "TimeBlock" DROP CONSTRAINT "TimeBlock_projectId_fkey";

-- DropForeignKey
ALTER TABLE "TimeBlock" DROP CONSTRAINT "TimeBlock_taskId_fkey";

-- DropForeignKey
ALTER TABLE "TimeBlock" DROP CONSTRAINT "TimeBlock_habitId_fkey";

-- DropForeignKey
ALTER TABLE "TimeBlockTemplate" DROP CONSTRAINT "TimeBlockTemplate_userId_fkey";

-- AlterTable
ALTER TABLE "users" DROP COLUMN "work_mode";

-- AlterTable
ALTER TABLE "daily_entries" ADD COLUMN     "day_start_skipped" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "day_started_at" TIMESTAMPTZ(3),
ADD COLUMN     "plan_edited_at" TIMESTAMPTZ(3);

-- DropTable
DROP TABLE "DailyPlan";

-- DropTable
DROP TABLE "TimeBlock";

-- DropTable
DROP TABLE "TimeBlockTemplate";

-- BlockSource loses the unused v1 CALENDAR value (its only column was dropped above).
DROP TYPE "BlockSource";
CREATE TYPE "BlockSource" AS ENUM ('TEMPLATE', 'MANUAL', 'AI');
-- CreateTable
CREATE TABLE "template_blocks" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "work_mode" "WorkMode" NOT NULL,
    "start_min" SMALLINT NOT NULL,
    "end_min" SMALLINT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" "BlockKind" NOT NULL,
    "movable" BOOLEAN NOT NULL DEFAULT true,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "habit_id" TEXT,
    "project_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "template_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "time_blocks" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "start_min" SMALLINT NOT NULL,
    "end_min" SMALLINT NOT NULL,
    "title" TEXT NOT NULL,
    "kind" "BlockKind" NOT NULL,
    "movable" BOOLEAN NOT NULL DEFAULT true,
    "locked" BOOLEAN NOT NULL DEFAULT false,
    "done_at" TIMESTAMPTZ(3),
    "source" "BlockSource" NOT NULL DEFAULT 'MANUAL',
    "template_block_id" TEXT,
    "task_id" TEXT,
    "habit_id" TEXT,
    "project_id" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "time_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "template_blocks_user_id_work_mode_start_min_idx" ON "template_blocks"("user_id", "work_mode", "start_min");

-- CreateIndex
CREATE INDEX "template_blocks_habit_id_idx" ON "template_blocks"("habit_id");

-- CreateIndex
CREATE INDEX "template_blocks_project_id_idx" ON "template_blocks"("project_id");

-- CreateIndex
CREATE INDEX "time_blocks_user_id_date_start_min_idx" ON "time_blocks"("user_id", "date", "start_min");

-- CreateIndex
CREATE INDEX "time_blocks_task_id_idx" ON "time_blocks"("task_id");

-- CreateIndex
CREATE INDEX "time_blocks_template_block_id_idx" ON "time_blocks"("template_block_id");

-- CreateIndex
CREATE INDEX "time_blocks_habit_id_idx" ON "time_blocks"("habit_id");

-- CreateIndex
CREATE INDEX "time_blocks_project_id_idx" ON "time_blocks"("project_id");

-- AddForeignKey
ALTER TABLE "template_blocks" ADD CONSTRAINT "template_blocks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_blocks" ADD CONSTRAINT "template_blocks_habit_id_fkey" FOREIGN KEY ("habit_id") REFERENCES "habits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "template_blocks" ADD CONSTRAINT "template_blocks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_blocks" ADD CONSTRAINT "time_blocks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_blocks" ADD CONSTRAINT "time_blocks_template_block_id_fkey" FOREIGN KEY ("template_block_id") REFERENCES "template_blocks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_blocks" ADD CONSTRAINT "time_blocks_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_blocks" ADD CONSTRAINT "time_blocks_habit_id_fkey" FOREIGN KEY ("habit_id") REFERENCES "habits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "time_blocks" ADD CONSTRAINT "time_blocks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §6.16, §6.17, §11.2).
ALTER TABLE "template_blocks" ADD CONSTRAINT "template_blocks_range_check" CHECK ("start_min" >= 0 AND "start_min" < "end_min" AND "end_min" <= 1440);
ALTER TABLE "template_blocks" ADD CONSTRAINT "template_blocks_lock_check" CHECK (NOT ("locked" AND "movable"));
ALTER TABLE "time_blocks" ADD CONSTRAINT "time_blocks_range_check" CHECK ("start_min" >= 0 AND "start_min" < "end_min" AND "end_min" <= 1440);
ALTER TABLE "time_blocks" ADD CONSTRAINT "time_blocks_lock_check" CHECK (NOT ("locked" AND "movable"));

-- Security (DATABASE §14).
ALTER TABLE "template_blocks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "time_blocks" ENABLE ROW LEVEL SECURITY;