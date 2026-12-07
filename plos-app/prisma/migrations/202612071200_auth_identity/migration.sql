-- Phase 3.1: identity reshape (DATABASE §5.1–5.3, ARCHITECTURE §7.1).
-- Hand-written so the user table is renamed in place: the v1 foreign keys keep pointing
-- at it and stage rows survive. NextAuth's tables are dropped.

CREATE TYPE "ThemePref" AS ENUM ('SYSTEM', 'LIGHT', 'DARK');

DROP TABLE "Account";
DROP TABLE "Session";
DROP TABLE "VerificationToken";

-- users ---------------------------------------------------------------------------------
ALTER TABLE "User" RENAME TO "users";
ALTER TABLE "users" RENAME CONSTRAINT "User_pkey" TO "users_pkey";
ALTER INDEX "User_email_key" RENAME TO "users_email_key";

-- Accounts without a password (v1 dev logins) can't sign in to v2.
DELETE FROM "users" WHERE "passwordHash" IS NULL;
UPDATE "users" SET "email" = lower("email") WHERE "email" <> lower("email");

ALTER TABLE "users"
  DROP COLUMN "name",
  DROP COLUMN "image",
  DROP COLUMN "emailVerified";

ALTER TABLE "users" RENAME COLUMN "passwordHash" TO "password_hash";
ALTER TABLE "users" RENAME COLUMN "firstName" TO "first_name";
ALTER TABLE "users" RENAME COLUMN "lastName" TO "last_name";
ALTER TABLE "users" RENAME COLUMN "aiProvider" TO "ai_provider";
ALTER TABLE "users" RENAME COLUMN "workMode" TO "work_mode";
ALTER TABLE "users" RENAME COLUMN "createdAt" TO "created_at";
ALTER TABLE "users" RENAME COLUMN "updatedAt" TO "updated_at";

ALTER TABLE "users"
  ALTER COLUMN "password_hash" SET NOT NULL,
  ALTER COLUMN "created_at" TYPE TIMESTAMPTZ(3) USING "created_at" AT TIME ZONE 'UTC',
  ALTER COLUMN "updated_at" TYPE TIMESTAMPTZ(3) USING "updated_at" AT TIME ZONE 'UTC',
  ADD COLUMN "time_zone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  ADD COLUMN "theme" "ThemePref" NOT NULL DEFAULT 'SYSTEM',
  ADD COLUMN "quiet_start_min" SMALLINT NOT NULL DEFAULT 1350,
  ADD COLUMN "quiet_end_min" SMALLINT NOT NULL DEFAULT 390,
  ADD COLUMN "ai_learn_from_journal" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "second_income_target" DECIMAL(12,2),
  ADD COLUMN "work_mode_by_weekday" JSONB NOT NULL DEFAULT '{"1":"WFO","2":"WFO","3":"WFO","4":"WFO","5":"WFO","6":"SATURDAY","7":"SUNDAY"}',
  ADD COLUMN "onboarded_at" TIMESTAMPTZ(3);

ALTER TABLE "users"
  ADD CONSTRAINT "users_email_lower_check" CHECK ("email" = lower("email")),
  ADD CONSTRAINT "users_quiet_start_min_check" CHECK ("quiet_start_min" BETWEEN 0 AND 1440),
  ADD CONSTRAINT "users_quiet_end_min_check" CHECK ("quiet_end_min" BETWEEN 0 AND 1440),
  ADD CONSTRAINT "users_second_income_target_check" CHECK ("second_income_target" >= 0);

-- sessions ------------------------------------------------------------------------------
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sessions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");
CREATE INDEX "sessions_expires_at_idx" ON "sessions"("expires_at");
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- password_reset_tokens -----------------------------------------------------------------
CREATE TABLE "password_reset_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "used_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "password_reset_tokens_token_hash_key" ON "password_reset_tokens"("token_hash");
CREATE INDEX "password_reset_tokens_user_id_idx" ON "password_reset_tokens"("user_id");
CREATE INDEX "password_reset_tokens_expires_at_idx" ON "password_reset_tokens"("expires_at");
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Security (DATABASE §14). "users" keeps the RLS enabled by the baseline.
ALTER TABLE "sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "password_reset_tokens" ENABLE ROW LEVEL SECURITY;
