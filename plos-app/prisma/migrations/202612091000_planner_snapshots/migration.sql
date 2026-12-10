-- Phase 9.6: Master Planner snapshots and loan terms (DATABASE §7.6-7.7, PRD FR-FIN-06..10).
-- Snapshots are immutable; content_hash is indexed, not unique: a sync matching the
-- latest snapshot adds nothing (API §8.1), checked under a per-user lock.

-- CreateEnum
CREATE TYPE "PlannerSection" AS ENUM ('ASSET', 'LIABILITY', 'INFLOW', 'OUTFLOW');

-- CreateTable
CREATE TABLE "planner_snapshots" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "import_batch_id" TEXT NOT NULL,
    "content_hash" TEXT NOT NULL,
    "taken_at" TIMESTAMPTZ(3) NOT NULL,
    "total_assets" DECIMAL(14,2) NOT NULL,
    "total_liabilities" DECIMAL(14,2) NOT NULL,
    "liquid_assets" DECIMAL(14,2) NOT NULL,
    "profile" JSONB NOT NULL,
    "assumptions" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "planner_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planner_holdings" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "snapshot_id" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "current_value" DECIMAL(14,2) NOT NULL,
    "invested" DECIMAL(14,2) NOT NULL,
    "monthly_sip" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "is_liquid" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "planner_holdings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planner_line_items" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "snapshot_id" TEXT NOT NULL,
    "section" "PlannerSection" NOT NULL,
    "external_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "group_name" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "planner_line_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planner_goals" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "snapshot_id" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "years" DECIMAL(5,2) NOT NULL,
    "current_amount" DECIMAL(14,2) NOT NULL,
    "target_amount" DECIMAL(14,2) NOT NULL,
    "inflation_pct" DECIMAL(5,2) NOT NULL,
    "step_up_pct" DECIMAL(5,2) NOT NULL,
    "monthly_sip" DECIMAL(12,2) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "planner_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "liability_terms" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "liability_key" TEXT NOT NULL,
    "emi" DECIMAL(12,2) NOT NULL,
    "annual_rate_pct" DECIMAL(5,2),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "liability_terms_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "planner_snapshots_import_batch_id_key" ON "planner_snapshots"("import_batch_id");

-- CreateIndex
CREATE INDEX "planner_snapshots_user_id_taken_at_idx" ON "planner_snapshots"("user_id", "taken_at" DESC);

-- CreateIndex
CREATE INDEX "planner_snapshots_user_id_content_hash_idx" ON "planner_snapshots"("user_id", "content_hash");

-- CreateIndex
CREATE INDEX "planner_holdings_user_id_idx" ON "planner_holdings"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "planner_holdings_snapshot_id_external_id_key" ON "planner_holdings"("snapshot_id", "external_id");

-- CreateIndex
CREATE INDEX "planner_line_items_user_id_idx" ON "planner_line_items"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "planner_line_items_snapshot_id_section_external_id_key" ON "planner_line_items"("snapshot_id", "section", "external_id");

-- CreateIndex
CREATE INDEX "planner_goals_user_id_idx" ON "planner_goals"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "planner_goals_snapshot_id_external_id_key" ON "planner_goals"("snapshot_id", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "liability_terms_user_id_liability_key_key" ON "liability_terms"("user_id", "liability_key");

-- AddForeignKey
ALTER TABLE "planner_snapshots" ADD CONSTRAINT "planner_snapshots_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planner_snapshots" ADD CONSTRAINT "planner_snapshots_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "import_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planner_holdings" ADD CONSTRAINT "planner_holdings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planner_holdings" ADD CONSTRAINT "planner_holdings_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "planner_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planner_line_items" ADD CONSTRAINT "planner_line_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planner_line_items" ADD CONSTRAINT "planner_line_items_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "planner_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planner_goals" ADD CONSTRAINT "planner_goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planner_goals" ADD CONSTRAINT "planner_goals_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "planner_snapshots"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "liability_terms" ADD CONSTRAINT "liability_terms_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §7.6, §7.7).
ALTER TABLE "planner_snapshots" ADD CONSTRAINT "planner_snapshots_totals_check" CHECK ("total_assets" >= 0 AND "total_liabilities" >= 0 AND "liquid_assets" >= 0);
ALTER TABLE "planner_holdings" ADD CONSTRAINT "planner_holdings_amounts_check" CHECK ("current_value" >= 0 AND "invested" >= 0 AND "monthly_sip" >= 0);
ALTER TABLE "planner_line_items" ADD CONSTRAINT "planner_line_items_amount_check" CHECK ("amount" >= 0);
ALTER TABLE "planner_goals" ADD CONSTRAINT "planner_goals_numbers_check" CHECK ("years" >= 0 AND "current_amount" >= 0 AND "target_amount" >= 0 AND "inflation_pct" >= 0 AND "step_up_pct" >= 0 AND "monthly_sip" >= 0);
ALTER TABLE "liability_terms" ADD CONSTRAINT "liability_terms_emi_check" CHECK ("emi" > 0);
ALTER TABLE "liability_terms" ADD CONSTRAINT "liability_terms_rate_check" CHECK ("annual_rate_pct" IS NULL OR ("annual_rate_pct" >= 0 AND "annual_rate_pct" <= 60));

-- Security (DATABASE §14).
ALTER TABLE "planner_snapshots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "planner_holdings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "planner_line_items" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "planner_goals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "liability_terms" ENABLE ROW LEVEL SECURITY;
