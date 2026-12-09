-- Phase 11.2: businesses (PRD §7.10, DATABASE §8.1–8.4) and the business_id links on
-- projects, tasks and finance transactions. Transactions are linked from their
-- #biz-<slug> note tags when a business with that slug is created (FR-FIN-13).

-- CreateEnum
CREATE TYPE "BusinessType" AS ENUM ('SAAS', 'EDUCATION', 'CONTENT', 'SERVICES', 'WEBSITE');

-- CreateEnum
CREATE TYPE "BusinessStage" AS ENUM ('IDEA', 'VALIDATE', 'BUILD', 'LAUNCH', 'FIRST_REVENUE', 'GROW', 'SCALE');

-- CreateEnum
CREATE TYPE "BusinessStatus" AS ENUM ('ACTIVE', 'PAUSED', 'STOPPED');

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "business_id" TEXT;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "business_id" TEXT;

-- AlterTable
ALTER TABLE "finance_transactions" ADD COLUMN     "business_id" TEXT;

-- CreateTable
CREATE TABLE "businesses" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "url" TEXT,
    "type" "BusinessType" NOT NULL,
    "stage" "BusinessStage" NOT NULL DEFAULT 'IDEA',
    "pitch" TEXT,
    "north_star_kpi_id" TEXT,
    "revenue_target" DECIMAL(12,2),
    "status" "BusinessStatus" NOT NULL DEFAULT 'ACTIVE',
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "businesses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business_checklist_items" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "stage" "BusinessStage" NOT NULL,
    "text" TEXT NOT NULL,
    "done_at" TIMESTAMPTZ(3),
    "sort_order" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "business_checklist_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business_kpis" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "business_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT NOT NULL,
    "target" DECIMAL(14,2),
    "sort_order" SMALLINT NOT NULL DEFAULT 0,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "business_kpis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kpi_entries" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "kpi_id" TEXT NOT NULL,
    "week_start" DATE NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "kpi_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "businesses_north_star_kpi_id_idx" ON "businesses"("north_star_kpi_id");

-- CreateIndex
CREATE UNIQUE INDEX "businesses_user_id_slug_key" ON "businesses"("user_id", "slug");

-- CreateIndex
CREATE INDEX "business_checklist_items_business_id_stage_sort_order_idx" ON "business_checklist_items"("business_id", "stage", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "business_kpis_business_id_name_key" ON "business_kpis"("business_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "kpi_entries_kpi_id_week_start_key" ON "kpi_entries"("kpi_id", "week_start");

-- CreateIndex
CREATE INDEX "business_checklist_items_user_id_idx" ON "business_checklist_items"("user_id");

-- CreateIndex
CREATE INDEX "business_kpis_user_id_idx" ON "business_kpis"("user_id");

-- CreateIndex
CREATE INDEX "kpi_entries_user_id_idx" ON "kpi_entries"("user_id");

-- CreateIndex
CREATE INDEX "projects_business_id_idx" ON "projects"("business_id");

-- CreateIndex
CREATE INDEX "tasks_business_id_idx" ON "tasks"("business_id");

-- CreateIndex
CREATE INDEX "finance_transactions_business_idx" ON "finance_transactions"("user_id", "business_id", "occurred_on") WHERE (business_id IS NOT NULL);

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_north_star_kpi_id_fkey" FOREIGN KEY ("north_star_kpi_id") REFERENCES "business_kpis"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_checklist_items" ADD CONSTRAINT "business_checklist_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_checklist_items" ADD CONSTRAINT "business_checklist_items_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_kpis" ADD CONSTRAINT "business_kpis_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_kpis" ADD CONSTRAINT "business_kpis_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kpi_entries" ADD CONSTRAINT "kpi_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kpi_entries" ADD CONSTRAINT "kpi_entries_kpi_id_fkey" FOREIGN KEY ("kpi_id") REFERENCES "business_kpis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §8.1–8.4).
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_slug_check" CHECK ("slug" ~ '^[a-z0-9-]{2,40}$');
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_revenue_target_check" CHECK ("revenue_target" IS NULL OR "revenue_target" >= 0);
ALTER TABLE "business_kpis" ADD CONSTRAINT "business_kpis_target_check" CHECK ("target" IS NULL OR "target" >= 0);
ALTER TABLE "kpi_entries" ADD CONSTRAINT "kpi_entries_value_check" CHECK ("value" >= 0);

-- Security (DATABASE §14).
ALTER TABLE "businesses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "business_checklist_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "business_kpis" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "kpi_entries" ENABLE ROW LEVEL SECURITY;
