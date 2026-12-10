-- Phase 6.2: projects reshaped to DATABASE §6.7 (PD1: drop + create, no data kept).
-- v1 status becomes stage; v1 project checklist items (SubTask) are removed (DATABASE §19).

-- CreateEnum
CREATE TYPE "ProjectStage" AS ENUM ('IDEA', 'FOCUS', 'LIVE', 'PARKED', 'ARCHIVED');

-- DropForeignKey
ALTER TABLE "Project" DROP CONSTRAINT "Project_userId_fkey";

-- DropForeignKey
ALTER TABLE "tasks" DROP CONSTRAINT "tasks_project_id_fkey";

-- DropForeignKey
ALTER TABLE "SubTask" DROP CONSTRAINT "SubTask_projectId_fkey";

-- DropForeignKey
ALTER TABLE "TimeBlock" DROP CONSTRAINT "TimeBlock_projectId_fkey";

-- Tasks and time blocks lose their link to the dropped v1 projects (PD1: no data kept).
UPDATE "tasks" SET "project_id" = NULL WHERE "project_id" IS NOT NULL;
UPDATE "TimeBlock" SET "projectId" = NULL WHERE "projectId" IS NOT NULL;

-- DropTable
DROP TABLE "Project";

-- DropTable
DROP TABLE "SubTask";

-- DropEnum
DROP TYPE "ProjectStatus";

-- CreateTable
CREATE TABLE "projects" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "pillar_id" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "notes" TEXT,
    "type" "ProjectType" NOT NULL DEFAULT 'PERSONAL',
    "stage" "ProjectStage" NOT NULL DEFAULT 'IDEA',
    "milestones" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "emoji" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_user_id_stage_idx" ON "projects"("user_id", "stage");

-- CreateIndex
CREATE INDEX "projects_pillar_id_idx" ON "projects"("pillar_id");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_pillar_id_fkey" FOREIGN KEY ("pillar_id") REFERENCES "pillars"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TimeBlock" ADD CONSTRAINT "TimeBlock_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Security (DATABASE §14).
ALTER TABLE "projects" ENABLE ROW LEVEL SECURITY;
