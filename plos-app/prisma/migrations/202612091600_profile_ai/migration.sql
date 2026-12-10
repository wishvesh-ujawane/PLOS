-- Phase 10.9: AI-written About me profile (PRD FR-PRF-03..07, DATABASE §9.9).
-- ai_inputs_hash: what the last AI summary was written from, so unchanged sections
-- aren't rewritten. LIFE_EVENT: follow-ups proposed after a life event (always tier 2).

-- AlterEnum
ALTER TYPE "SourceType" ADD VALUE 'LIFE_EVENT';

-- AlterTable
ALTER TABLE "profile_sections" ADD COLUMN "ai_inputs_hash" TEXT;