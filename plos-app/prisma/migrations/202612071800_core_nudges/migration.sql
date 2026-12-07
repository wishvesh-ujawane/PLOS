-- Phase 5.3: nudges reshaped to DATABASE §9.5 (PD1: drop + create, no data kept).

-- CreateEnum
CREATE TYPE "Severity" AS ENUM ('INFO', 'WARN', 'ALERT');

-- DropForeignKey
ALTER TABLE "Nudge" DROP CONSTRAINT "Nudge_userId_fkey";

-- DropTable
DROP TABLE "Nudge";

-- DropEnum
DROP TYPE "NudgeKind";

-- DropEnum
DROP TYPE "NudgeSeverity";

-- CreateTable
CREATE TABLE "nudges" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "pillar_id" TEXT,
    "severity" "Severity" NOT NULL DEFAULT 'INFO',
    "source" "NudgeSource" NOT NULL DEFAULT 'SYSTEM',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "link_url" TEXT,
    "entity_type" TEXT,
    "entity_id" TEXT,
    "dedupe_key" TEXT NOT NULL,
    "dismissed_at" TIMESTAMPTZ(3),
    "acted_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "nudges_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "nudges_open_idx" ON "nudges"("user_id", "created_at" DESC) WHERE (dismissed_at IS NULL AND acted_at IS NULL);

-- CreateIndex
CREATE INDEX "nudges_pillar_id_idx" ON "nudges"("pillar_id");

-- CreateIndex
CREATE UNIQUE INDEX "nudges_open_dedupe_key" ON "nudges"("user_id", "dedupe_key") WHERE (dismissed_at IS NULL AND acted_at IS NULL);

-- AddForeignKey
ALTER TABLE "nudges" ADD CONSTRAINT "nudges_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nudges" ADD CONSTRAINT "nudges_pillar_id_fkey" FOREIGN KEY ("pillar_id") REFERENCES "pillars"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §9.5, §11.2).
ALTER TABLE "nudges" ADD CONSTRAINT "nudges_link_url_check" CHECK ("link_url" IS NULL OR ("link_url" LIKE '/%' AND "link_url" NOT LIKE '//%'));

-- Security (DATABASE §14).
ALTER TABLE "nudges" ENABLE ROW LEVEL SECURITY;
