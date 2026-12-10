-- Phase 11.4: health core (PRD §7.11, DATABASE §8.5–8.8). The v1 HealthLog table is
-- replaced (PD1: drop and create; mood and energy live on daily_entries). PLOS never
-- calculates or suggests doses: medications.dose is free text as prescribed.

-- CreateEnum
CREATE TYPE "DataSource" AS ENUM ('MANUAL', 'DEVICE');

-- CreateEnum
CREATE TYPE "DoseStatus" AS ENUM ('TAKEN', 'SKIPPED', 'MISSED');

-- DropForeignKey
ALTER TABLE "HealthLog" DROP CONSTRAINT "HealthLog_userId_fkey";

-- DropTable
DROP TABLE "HealthLog";

-- DropEnum
DROP TYPE "HealthType";

-- CreateTable
CREATE TABLE "health_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "metric" "HealthMetric" NOT NULL,
    "value" DECIMAL(8,2) NOT NULL,
    "workout_type" TEXT,
    "source" "DataSource" NOT NULL DEFAULT 'MANUAL',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "health_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medications" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dose" TEXT NOT NULL,
    "times_min" SMALLINT[],
    "days_of_week" SMALLINT[] DEFAULT ARRAY[]::SMALLINT[],
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "medications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medication_doses" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "medication_id" TEXT NOT NULL,
    "scheduled_for" TIMESTAMPTZ(3) NOT NULL,
    "status" "DoseStatus" NOT NULL,
    "recorded_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "medication_doses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checkups" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "interval_months" SMALLINT,
    "last_done_on" DATE,
    "next_due_on" DATE,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "checkups_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "health_logs_user_id_metric_date_idx" ON "health_logs"("user_id", "metric", "date");

-- CreateIndex
CREATE UNIQUE INDEX "health_logs_user_id_date_metric_source_key" ON "health_logs"("user_id", "date", "metric", "source");

-- CreateIndex
CREATE INDEX "medications_active_idx" ON "medications"("user_id") WHERE (active);

-- CreateIndex
CREATE INDEX "medication_doses_user_id_scheduled_for_idx" ON "medication_doses"("user_id", "scheduled_for");

-- CreateIndex
CREATE UNIQUE INDEX "medication_doses_medication_id_scheduled_for_key" ON "medication_doses"("medication_id", "scheduled_for");

-- CreateIndex
CREATE INDEX "checkups_user_id_next_due_on_idx" ON "checkups"("user_id", "next_due_on");

-- AddForeignKey
ALTER TABLE "health_logs" ADD CONSTRAINT "health_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medications" ADD CONSTRAINT "medications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_doses" ADD CONSTRAINT "medication_doses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_doses" ADD CONSTRAINT "medication_doses_medication_id_fkey" FOREIGN KEY ("medication_id") REFERENCES "medications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkups" ADD CONSTRAINT "checkups_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §8.5–8.8, §11.2): plausible values per metric.
ALTER TABLE "health_logs" ADD CONSTRAINT "health_logs_value_check" CHECK (
  "value" >= 0
  AND ("metric" <> 'SLEEP_HOURS' OR "value" <= 24)
  AND ("metric" <> 'STEPS' OR "value" <= 100000)
  AND ("metric" <> 'WORKOUT_MIN' OR "value" <= 1440)
  AND ("metric" <> 'WEIGHT_KG' OR "value" BETWEEN 20 AND 300)
  AND ("metric" <> 'WATER_L' OR "value" <= 15)
);
ALTER TABLE "health_logs" ADD CONSTRAINT "health_logs_workout_type_check" CHECK ("workout_type" IS NULL OR "metric" = 'WORKOUT_MIN');
ALTER TABLE "medications" ADD CONSTRAINT "medications_times_check" CHECK ("times_min" IS NOT NULL AND cardinality("times_min") >= 1 AND 0 <= ALL("times_min") AND 1439 >= ALL("times_min"));
ALTER TABLE "medications" ADD CONSTRAINT "medications_days_check" CHECK ("days_of_week" IS NOT NULL AND 1 <= ALL("days_of_week") AND 7 >= ALL("days_of_week"));
ALTER TABLE "medications" ADD CONSTRAINT "medications_dates_check" CHECK ("end_date" IS NULL OR "end_date" >= "start_date");
ALTER TABLE "checkups" ADD CONSTRAINT "checkups_interval_check" CHECK ("interval_months" IS NULL OR "interval_months" BETWEEN 1 AND 120);

-- Security (DATABASE §14).
ALTER TABLE "health_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "medications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "medication_doses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "checkups" ENABLE ROW LEVEL SECURITY;