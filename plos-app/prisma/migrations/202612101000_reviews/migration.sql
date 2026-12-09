-- Phase 11.1: weekly review (PRD §7.4, DATABASE §6.18–6.19).
-- ai_draft holds the Zod ReviewDraft (status + per-pillar AI summary); finalising copies
-- each pillar's score and status text to pillars in the same transaction.

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('DRAFT', 'FINAL');

-- CreateTable
CREATE TABLE "reviews" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "week_start" DATE NOT NULL,
    "status" "ReviewStatus" NOT NULL DEFAULT 'DRAFT',
    "focus_pillars" "PillarKey"[] DEFAULT ARRAY[]::"PillarKey"[],
    "ai_draft" JSONB,
    "finalised_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_pillars" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "review_id" TEXT NOT NULL,
    "pillar_id" TEXT NOT NULL,
    "score" SMALLINT,
    "now_text" TEXT,
    "target_text" TEXT,
    "next_text" TEXT,
    "summary" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "review_pillars_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "reviews_user_id_week_start_key" ON "reviews"("user_id", "week_start");

-- CreateIndex
CREATE INDEX "review_pillars_user_id_pillar_id_idx" ON "review_pillars"("user_id", "pillar_id");

-- CreateIndex
CREATE UNIQUE INDEX "review_pillars_review_id_pillar_id_key" ON "review_pillars"("review_id", "pillar_id");

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_pillars" ADD CONSTRAINT "review_pillars_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_pillars" ADD CONSTRAINT "review_pillars_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_pillars" ADD CONSTRAINT "review_pillars_pillar_id_fkey" FOREIGN KEY ("pillar_id") REFERENCES "pillars"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §6.18–6.19).
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_finalised_check" CHECK (("status" = 'FINAL') = ("finalised_at" IS NOT NULL));
ALTER TABLE "review_pillars" ADD CONSTRAINT "review_pillars_score_check" CHECK ("score" IS NULL OR "score" BETWEEN 1 AND 10);

-- Security (DATABASE §14).
ALTER TABLE "reviews" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "review_pillars" ENABLE ROW LEVEL SECURITY;
