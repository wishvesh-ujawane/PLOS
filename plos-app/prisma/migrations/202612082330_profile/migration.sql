-- Phase 8.8: About me profile foundations (DATABASE §9.9–9.11, PRD §7.21).

-- CreateEnum
CREATE TYPE "ProfileSectionKey" AS ENUM ('BASICS', 'PILLAR', 'WORK_STYLE', 'GOALS', 'PEOPLE', 'PATTERNS');

-- CreateEnum
CREATE TYPE "ProfileAuthor" AS ENUM ('RULES', 'AI', 'OWNER');

-- CreateEnum
CREATE TYPE "LifeEventKind" AS ENUM ('FAMILY', 'HOME', 'WORK', 'HEALTH', 'MONEY', 'EDUCATION', 'MOVE', 'OTHER');

-- CreateTable
CREATE TABLE "profile_sections" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "key" "ProfileSectionKey" NOT NULL,
    "pillar_id" TEXT,
    "summary" TEXT,
    "summary_author" "ProfileAuthor",
    "summary_updated_at" TIMESTAMPTZ(3),
    "owner_notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "profile_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profile_revisions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "section_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "summary" TEXT,
    "owner_notes" TEXT,
    "author" "ProfileAuthor" NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "profile_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "life_events" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "title" TEXT NOT NULL,
    "kind" "LifeEventKind" NOT NULL,
    "pillar_id" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "life_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "profile_sections_pillar_id_idx" ON "profile_sections"("pillar_id");

-- CreateIndex
CREATE UNIQUE INDEX "profile_sections_general_key" ON "profile_sections"("user_id", "key") WHERE (pillar_id IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "profile_sections_pillar_key" ON "profile_sections"("user_id", "pillar_id") WHERE (key = 'PILLAR');

-- CreateIndex
CREATE INDEX "profile_revisions_user_id_idx" ON "profile_revisions"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "profile_revisions_section_id_version_key" ON "profile_revisions"("section_id", "version");

-- CreateIndex
CREATE INDEX "life_events_user_id_date_idx" ON "life_events"("user_id", "date");

-- CreateIndex
CREATE INDEX "life_events_pillar_id_idx" ON "life_events"("pillar_id");

-- AddForeignKey
ALTER TABLE "profile_sections" ADD CONSTRAINT "profile_sections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_sections" ADD CONSTRAINT "profile_sections_pillar_id_fkey" FOREIGN KEY ("pillar_id") REFERENCES "pillars"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_revisions" ADD CONSTRAINT "profile_revisions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_revisions" ADD CONSTRAINT "profile_revisions_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "profile_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "life_events" ADD CONSTRAINT "life_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "life_events" ADD CONSTRAINT "life_events_pillar_id_fkey" FOREIGN KEY ("pillar_id") REFERENCES "pillars"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §9.9).
ALTER TABLE "profile_sections" ADD CONSTRAINT "profile_sections_pillar_check" CHECK (("key" = 'PILLAR') = ("pillar_id" IS NOT NULL));
ALTER TABLE "profile_sections" ADD CONSTRAINT "profile_sections_version_check" CHECK ("version" >= 1);

-- Security (DATABASE §14).
ALTER TABLE "profile_sections" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "profile_revisions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "life_events" ENABLE ROW LEVEL SECURITY;
