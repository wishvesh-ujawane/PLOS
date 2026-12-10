-- Phase 10.4: ai_memories reshaped to DATABASE §9.3 (PRD §8.2; PD1: drop + create, no
-- v1 memories kept). Adds pillar, sensitivity, status (REJECTED = "never remember this")
-- and provenance (source_type/source_id).

-- CreateEnum
CREATE TYPE "MemoryKind" AS ENUM ('FACT', 'PREFERENCE', 'CONTEXT', 'GOAL');

-- CreateEnum
CREATE TYPE "Sensitivity" AS ENUM ('NORMAL', 'PERSONAL', 'SENSITIVE');

-- CreateEnum
CREATE TYPE "MemoryStatus" AS ENUM ('ACTIVE', 'PENDING', 'REJECTED');

-- DropForeignKey
ALTER TABLE "AiMemory" DROP CONSTRAINT "AiMemory_userId_fkey";

-- DropTable
DROP TABLE "AiMemory";

-- DropEnum
DROP TYPE "AiMemoryKind";

-- DropEnum
DROP TYPE "AiMemorySource";

-- CreateTable
CREATE TABLE "ai_memories" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "kind" "MemoryKind" NOT NULL,
    "pillar_id" TEXT,
    "content" TEXT NOT NULL,
    "salience" SMALLINT NOT NULL DEFAULT 3,
    "sensitivity" "Sensitivity" NOT NULL DEFAULT 'NORMAL',
    "status" "MemoryStatus" NOT NULL,
    "source_type" "SourceType" NOT NULL,
    "source_id" TEXT,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMPTZ(3),
    "last_used_at" TIMESTAMPTZ(3),
    "use_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ai_memories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_memories_user_id_status_pinned_salience_updated_at_idx" ON "ai_memories"("user_id", "status", "pinned" DESC, "salience" DESC, "updated_at" DESC);

-- CreateIndex
CREATE INDEX "ai_memories_active_pillar_idx" ON "ai_memories"("user_id", "pillar_id") WHERE (status = 'ACTIVE');

-- AddForeignKey
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_pillar_id_fkey" FOREIGN KEY ("pillar_id") REFERENCES "pillars"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §9.3).
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_salience_check" CHECK ("salience" BETWEEN 1 AND 5);
ALTER TABLE "ai_memories" ADD CONSTRAINT "ai_memories_use_count_check" CHECK ("use_count" >= 0);

-- Security (DATABASE §14).
ALTER TABLE "ai_memories" ENABLE ROW LEVEL SECURITY;