-- Phase 6.5: daily_entries (DATABASE §6.13) and journals reshaped to §6.14 (PD1: drop +
-- create, no data kept). v1 DailyPlan stays until the Planning rebuild (Phase 7).

-- DropForeignKey
ALTER TABLE "Journal" DROP CONSTRAINT "Journal_userId_fkey";

-- DropTable
DROP TABLE "Journal";

-- CreateTable
CREATE TABLE "journals" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "content_json" JSONB NOT NULL,
    "content_text" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "journals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "daily_entries" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "one_thing" TEXT,
    "one_thing_done_at" TIMESTAMPTZ(3),
    "did" TEXT,
    "off_track" TEXT,
    "mood" SMALLINT,
    "energy" SMALLINT,
    "work_mode" "WorkMode",
    "plan_created_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "daily_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "journals_user_id_date_key" ON "journals"("user_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "daily_entries_user_id_date_key" ON "daily_entries"("user_id", "date");

-- AddForeignKey
ALTER TABLE "journals" ADD CONSTRAINT "journals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_entries" ADD CONSTRAINT "daily_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §6.13, §11.2).
ALTER TABLE "daily_entries" ADD CONSTRAINT "daily_entries_mood_check" CHECK ("mood" IS NULL OR "mood" BETWEEN 1 AND 5);
ALTER TABLE "daily_entries" ADD CONSTRAINT "daily_entries_energy_check" CHECK ("energy" IS NULL OR "energy" BETWEEN 1 AND 5);

-- Security (DATABASE §14).
ALTER TABLE "journals" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "daily_entries" ENABLE ROW LEVEL SECURITY;
