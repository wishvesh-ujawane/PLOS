-- Phase 5.5: people, contact logs and key dates (DATABASE §6.4–6.6).

-- CreateTable
CREATE TABLE "people" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "relationship" TEXT,
    "city" TEXT,
    "notes" TEXT,
    "contact_every_days" SMALLINT,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "people_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "person_id" TEXT NOT NULL,
    "contacted_on" DATE NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "key_dates" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "person_id" TEXT,
    "title" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "repeats_yearly" BOOLEAN NOT NULL DEFAULT true,
    "lead_days" SMALLINT[] DEFAULT ARRAY[(14)::smallint, (7)::smallint, (1)::smallint],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "key_dates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "people_user_id_idx" ON "people"("user_id");

-- CreateIndex
CREATE INDEX "contact_logs_user_id_person_id_contacted_on_idx" ON "contact_logs"("user_id", "person_id", "contacted_on" DESC);

-- CreateIndex
CREATE INDEX "contact_logs_person_id_idx" ON "contact_logs"("person_id");

-- CreateIndex
CREATE INDEX "key_dates_user_id_idx" ON "key_dates"("user_id");

-- CreateIndex
CREATE INDEX "key_dates_person_id_idx" ON "key_dates"("person_id");

-- AddForeignKey
ALTER TABLE "people" ADD CONSTRAINT "people_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_logs" ADD CONSTRAINT "contact_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_logs" ADD CONSTRAINT "contact_logs_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "key_dates" ADD CONSTRAINT "key_dates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "key_dates" ADD CONSTRAINT "key_dates_person_id_fkey" FOREIGN KEY ("person_id") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §6.4, §6.6, §11.2).
ALTER TABLE "people" ADD CONSTRAINT "people_contact_every_days_check" CHECK ("contact_every_days" IS NULL OR "contact_every_days" > 0);
ALTER TABLE "key_dates" ADD CONSTRAINT "key_dates_lead_days_check" CHECK ("lead_days" IS NOT NULL AND cardinality("lead_days") <= 5 AND 0 <= ALL ("lead_days") AND 60 >= ALL ("lead_days"));

-- Security (DATABASE §14).
ALTER TABLE "people" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "contact_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "key_dates" ENABLE ROW LEVEL SECURITY;
