-- Phase 6.8: learning_items reshaped to DATABASE §8.9 (PD1: drop + create, no data kept).
-- Adds pillar (Learning or Career), exam date and voucher fields (PRD FR-LRN-01).

-- DropForeignKey
ALTER TABLE "LearningItem" DROP CONSTRAINT "LearningItem_userId_fkey";

-- DropTable
DROP TABLE "LearningItem";

-- CreateTable
CREATE TABLE "learning_items" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "pillar_id" TEXT,
    "title" TEXT NOT NULL,
    "type" "LearningType" NOT NULL DEFAULT 'COURSE',
    "status" "LearningStatus" NOT NULL DEFAULT 'ACTIVE',
    "provider" TEXT,
    "url" TEXT,
    "notes" TEXT,
    "level" TEXT,
    "progress" SMALLINT NOT NULL DEFAULT 0,
    "total_units" INTEGER,
    "done_units" INTEGER,
    "started_on" DATE,
    "completed_on" DATE,
    "exam_date" DATE,
    "voucher_value" DECIMAL(10,2),
    "voucher_currency" CHAR(3),
    "voucher_expires_on" DATE,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "learning_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "learning_items_user_id_status_idx" ON "learning_items"("user_id", "status");

-- CreateIndex
CREATE INDEX "learning_items_pillar_id_idx" ON "learning_items"("pillar_id");

-- AddForeignKey
ALTER TABLE "learning_items" ADD CONSTRAINT "learning_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_items" ADD CONSTRAINT "learning_items_pillar_id_fkey" FOREIGN KEY ("pillar_id") REFERENCES "pillars"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §8.9, §11.2).
ALTER TABLE "learning_items" ADD CONSTRAINT "learning_items_progress_check" CHECK ("progress" BETWEEN 0 AND 100);
ALTER TABLE "learning_items" ADD CONSTRAINT "learning_items_units_check" CHECK (("total_units" IS NULL OR "total_units" >= 0) AND ("done_units" IS NULL OR "done_units" >= 0) AND ("done_units" IS NULL OR "total_units" IS NULL OR "done_units" <= "total_units"));
ALTER TABLE "learning_items" ADD CONSTRAINT "learning_items_exam_check" CHECK ("exam_date" IS NULL OR "type" = 'CERTIFICATION');
ALTER TABLE "learning_items" ADD CONSTRAINT "learning_items_voucher_check" CHECK (("voucher_value" IS NULL OR "voucher_value" >= 0) AND ("voucher_currency" IS NULL OR "voucher_currency" IN ('INR', 'USD')) AND ("voucher_value" IS NULL OR "voucher_currency" IS NOT NULL));

-- Security (DATABASE §14).
ALTER TABLE "learning_items" ENABLE ROW LEVEL SECURITY;