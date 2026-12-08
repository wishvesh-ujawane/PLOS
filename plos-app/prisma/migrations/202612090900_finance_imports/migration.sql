-- Phase 9.1: import-only finance (DATABASE §7.1-7.5, PRD §7.9). Replaces the v1
-- Finance Tracker tables (FinanceAccount, Budget removed; DATABASE §19).

-- CreateEnum
CREATE TYPE "Direction" AS ENUM ('INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "FinanceClass" AS ENUM ('SPEND', 'INCOME', 'SAVING_TRANSFER', 'DEBT_PAYMENT', 'RECONCILIATION');

-- CreateEnum
CREATE TYPE "ClassSource" AS ENUM ('PAYMENT_METHOD', 'SAVINGS_CORRECTION', 'NOTE_RULE', 'CATEGORY');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'BANK', 'CREDIT_CARD', 'CREDIT_CARD_PAYMENT');

-- CreateEnum
CREATE TYPE "SavingsCorrection" AS ENUM ('INCREASE', 'SPENT', 'TRANSFER');

-- CreateEnum
CREATE TYPE "ImportSource" AS ENUM ('FINANCE_CLARITY_CSV', 'PLANNER_JSON', 'PLANNER_SYNC', 'LIFEBOARD_JSON', 'PROFILE_MD', 'PLOS_EXPORT');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('PREVIEW', 'APPLIED', 'FAILED', 'EXPIRED');

-- DropForeignKey
ALTER TABLE "FinanceAccount" DROP CONSTRAINT "FinanceAccount_userId_fkey";

-- DropForeignKey
ALTER TABLE "FinanceCategory" DROP CONSTRAINT "FinanceCategory_userId_fkey";

-- DropForeignKey
ALTER TABLE "FinanceTransaction" DROP CONSTRAINT "FinanceTransaction_userId_fkey";

-- DropForeignKey
ALTER TABLE "FinanceTransaction" DROP CONSTRAINT "FinanceTransaction_accountId_fkey";

-- DropForeignKey
ALTER TABLE "FinanceTransaction" DROP CONSTRAINT "FinanceTransaction_categoryId_fkey";

-- DropForeignKey
ALTER TABLE "FinanceTransaction" DROP CONSTRAINT "FinanceTransaction_transferToAccountId_fkey";

-- DropForeignKey
ALTER TABLE "Budget" DROP CONSTRAINT "Budget_userId_fkey";

-- DropForeignKey
ALTER TABLE "Budget" DROP CONSTRAINT "Budget_categoryId_fkey";

-- DropTable
DROP TABLE "FinanceAccount";

-- DropTable
DROP TABLE "FinanceCategory";

-- DropTable
DROP TABLE "FinanceTransaction";

-- DropTable
DROP TABLE "Budget";

-- DropEnum
DROP TYPE "FinanceAccountKind";

-- DropEnum
DROP TYPE "FinanceCategoryKind";

-- DropEnum
DROP TYPE "FinanceTransactionKind";

-- CreateTable
CREATE TABLE "finance_categories" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "class" "FinanceClass" NOT NULL,
    "plan_line_key" TEXT,
    "planner_goal_key" TEXT,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "finance_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_category_aliases" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "source_name" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "finance_category_aliases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_note_rules" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "pattern" TEXT NOT NULL,
    "class" "FinanceClass" NOT NULL,
    "category_id" TEXT,
    "priority" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "finance_note_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_batches" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "source" "ImportSource" NOT NULL,
    "format_version" TEXT,
    "content_hash" TEXT NOT NULL,
    "status" "ImportStatus" NOT NULL DEFAULT 'PREVIEW',
    "preview" JSONB,
    "expires_at" TIMESTAMPTZ(3),
    "row_count" INTEGER NOT NULL DEFAULT 0,
    "new_count" INTEGER NOT NULL DEFAULT 0,
    "duplicate_count" INTEGER NOT NULL DEFAULT 0,
    "invalid_count" INTEGER NOT NULL DEFAULT 0,
    "totals" JSONB,
    "error_code" TEXT,
    "applied_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_transactions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "import_batch_id" TEXT NOT NULL,
    "occurred_on" DATE NOT NULL,
    "direction" "Direction" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "source_category" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "class" "FinanceClass" NOT NULL,
    "class_source" "ClassSource" NOT NULL,
    "payment_method" "PaymentMethod",
    "savings_correction" "SavingsCorrection",
    "note" VARCHAR(500),
    "fingerprint" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "finance_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "finance_categories_user_id_name_key" ON "finance_categories"("user_id", "name");

-- CreateIndex
CREATE INDEX "finance_category_aliases_category_id_idx" ON "finance_category_aliases"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "finance_category_aliases_user_id_source_name_key" ON "finance_category_aliases"("user_id", "source_name");

-- CreateIndex
CREATE INDEX "finance_note_rules_user_id_priority_idx" ON "finance_note_rules"("user_id", "priority");

-- CreateIndex
CREATE INDEX "finance_note_rules_category_id_idx" ON "finance_note_rules"("category_id");

-- CreateIndex
CREATE INDEX "import_batches_user_id_created_at_idx" ON "import_batches"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "import_batches_preview_expiry_idx" ON "import_batches"("expires_at") WHERE (status = 'PREVIEW');

-- CreateIndex
CREATE INDEX "finance_transactions_user_id_occurred_on_idx" ON "finance_transactions"("user_id", "occurred_on");

-- CreateIndex
CREATE INDEX "finance_transactions_user_id_category_id_occurred_on_idx" ON "finance_transactions"("user_id", "category_id", "occurred_on");

-- CreateIndex
CREATE INDEX "finance_transactions_reclassify_idx" ON "finance_transactions"("category_id") WHERE (class_source = 'CATEGORY');

-- CreateIndex
CREATE INDEX "finance_transactions_import_batch_id_idx" ON "finance_transactions"("import_batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "finance_transactions_user_id_fingerprint_key" ON "finance_transactions"("user_id", "fingerprint");

-- AddForeignKey
ALTER TABLE "finance_categories" ADD CONSTRAINT "finance_categories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_category_aliases" ADD CONSTRAINT "finance_category_aliases_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_category_aliases" ADD CONSTRAINT "finance_category_aliases_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "finance_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_note_rules" ADD CONSTRAINT "finance_note_rules_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_note_rules" ADD CONSTRAINT "finance_note_rules_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "finance_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "import_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "finance_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §7, §11).
ALTER TABLE "finance_categories" ADD CONSTRAINT "finance_categories_goal_key_check" CHECK ("planner_goal_key" IS NULL OR "class" = 'SAVING_TRANSFER');
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_counts_check" CHECK ("row_count" >= 0 AND "new_count" >= 0 AND "duplicate_count" >= 0 AND "invalid_count" >= 0);
ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_amount_check" CHECK ("amount" > 0);
ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_card_check" CHECK ("payment_method" IS NULL OR "payment_method" NOT IN ('CREDIT_CARD', 'CREDIT_CARD_PAYMENT') OR "direction" = 'EXPENSE');
ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_correction_class_check" CHECK ("savings_correction" IS NULL OR "class" = 'RECONCILIATION');
ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_correction_income_check" CHECK ("savings_correction" IS NULL OR "savings_correction" <> 'INCREASE' OR "direction" = 'INCOME');
ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_correction_expense_check" CHECK ("savings_correction" IS NULL OR "savings_correction" NOT IN ('SPENT', 'TRANSFER') OR "direction" = 'EXPENSE');

-- Security (DATABASE §14).
ALTER TABLE "finance_categories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "finance_category_aliases" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "finance_note_rules" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_batches" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "finance_transactions" ENABLE ROW LEVEL SECURITY;
