-- Phase 10.6: the AI-written morning brief is stored with the day's ranking
-- (DATABASE §9.6; owner decision 9 Dec 2026). Null when the AI hasn't written one.

-- AlterTable
ALTER TABLE "daily_rankings" ADD COLUMN "brief" TEXT;