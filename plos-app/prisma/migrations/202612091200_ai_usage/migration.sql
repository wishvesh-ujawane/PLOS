-- Phase 10.1: AI usage log (DATABASE §9.8, ARCHITECTURE §9.1). Counts and codes only;
-- no prompts or outputs. user_id is SET NULL so usage totals survive account deletion.

-- CreateTable
CREATE TABLE "ai_usage" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "feature" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "tokens_in" INTEGER NOT NULL,
    "tokens_out" INTEGER NOT NULL,
    "cost_estimate" DECIMAL(10,4),
    "latency_ms" INTEGER NOT NULL,
    "outcome" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_usage_user_id_created_at_idx" ON "ai_usage"("user_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §9.8).
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_tokens_check" CHECK ("tokens_in" >= 0 AND "tokens_out" >= 0 AND "latency_ms" >= 0);

-- Security (DATABASE §14).
ALTER TABLE "ai_usage" ENABLE ROW LEVEL SECURITY;