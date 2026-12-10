-- Phase 12.1: notifications (PRD §7.18, DATABASE §10.1–10.3, ARCHITECTURE §5.7):
-- preferences per type and channel, push devices, and the append-only delivery log
-- whose unique key stops duplicate sends.

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('MORNING_BRIEF', 'EVENING_CHECKIN', 'WEEKLY_REVIEW', 'MEDICATION', 'CHECKUP', 'KEY_DATE', 'APPROVALS_WAITING', 'TEST');

-- CreateEnum
CREATE TYPE "Channel" AS ENUM ('PUSH', 'EMAIL');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('SENT', 'FAILED', 'SKIPPED');

-- CreateTable
CREATE TABLE "notification_prefs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "channel" "Channel" NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "time_min" SMALLINT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notification_prefs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "device_label" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "failure_count" SMALLINT NOT NULL DEFAULT 0,
    "last_success_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "channel" "Channel" NOT NULL,
    "ref_type" TEXT,
    "ref_id" TEXT,
    "status" "DeliveryStatus" NOT NULL,
    "attempts" SMALLINT NOT NULL DEFAULT 1,
    "error_code" TEXT,
    "sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notification_prefs_user_id_type_channel_key" ON "notification_prefs"("user_id", "type", "channel");

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscriptions_active_idx" ON "push_subscriptions"("user_id") WHERE (active);

-- CreateIndex
CREATE UNIQUE INDEX "notification_logs_key_key" ON "notification_logs"("key");

-- CreateIndex
CREATE INDEX "notification_logs_user_id_created_at_idx" ON "notification_logs"("user_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "notification_prefs" ADD CONSTRAINT "notification_prefs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §10.1, §10.3).
ALTER TABLE "notification_prefs" ADD CONSTRAINT "notification_prefs_time_check" CHECK ("time_min" IS NULL OR "time_min" BETWEEN 0 AND 1439);
ALTER TABLE "notification_logs" ADD CONSTRAINT "notification_logs_attempts_check" CHECK ("attempts" BETWEEN 1 AND 3);
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_failures_check" CHECK ("failure_count" >= 0);

-- Security (DATABASE §14).
ALTER TABLE "notification_prefs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "push_subscriptions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_logs" ENABLE ROW LEVEL SECURITY;