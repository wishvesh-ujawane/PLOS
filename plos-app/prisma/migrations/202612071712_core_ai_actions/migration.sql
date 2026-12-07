-- Phase 5.2: AI action log and approvals (DATABASE §9.4).

-- CreateEnum
CREATE TYPE "AiActionStatus" AS ENUM ('APPLIED', 'PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'UNDONE', 'FAILED');

-- CreateEnum
CREATE TYPE "DecidedBy" AS ENUM ('AUTO', 'OWNER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "SourceType" AS ENUM ('CHAT_MESSAGE', 'JOURNAL', 'DAILY_ENTRY', 'REVIEW', 'PROFILE_IMPORT', 'IMPORT_BATCH', 'JOB', 'MANUAL');

-- CreateTable
CREATE TABLE "ai_actions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "tier" SMALLINT NOT NULL,
    "status" "AiActionStatus" NOT NULL,
    "payload" JSONB NOT NULL,
    "reason" TEXT,
    "source_type" "SourceType" NOT NULL,
    "source_id" TEXT,
    "target_type" TEXT,
    "target_id" TEXT,
    "undo_data" JSONB,
    "undo_until" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3),
    "decided_by" "DecidedBy",
    "decided_at" TIMESTAMPTZ(3),
    "error_code" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ai_actions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_actions_pending_idx" ON "ai_actions"("user_id", "expires_at") WHERE (status = 'PENDING');

-- CreateIndex
CREATE INDEX "ai_actions_user_id_source_type_source_id_idx" ON "ai_actions"("user_id", "source_type", "source_id");

-- AddForeignKey
ALTER TABLE "ai_actions" ADD CONSTRAINT "ai_actions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §9.4, §11.2).
ALTER TABLE "ai_actions" ADD CONSTRAINT "ai_actions_tier_check" CHECK ("tier" BETWEEN 0 AND 2);
ALTER TABLE "ai_actions" ADD CONSTRAINT "ai_actions_undo_tier_check" CHECK ("undo_until" IS NULL OR "tier" = 1);
ALTER TABLE "ai_actions" ADD CONSTRAINT "ai_actions_pending_expiry_check" CHECK ("status" <> 'PENDING' OR "expires_at" IS NOT NULL);

-- Security (DATABASE §14).
ALTER TABLE "ai_actions" ENABLE ROW LEVEL SECURITY;
