-- Phase 5.1 + 5.6: pillars (DATABASE §6.1) and personal access tokens (§5.4).

-- CreateEnum
CREATE TYPE "PillarKey" AS ENUM ('HEALTH', 'FINANCE', 'CAREER', 'BUSINESS', 'RELATIONSHIPS', 'LEARNING', 'MIND', 'HOME');

-- CreateEnum
CREATE TYPE "TokenScope" AS ENUM ('IMPORT_PLANNER', 'IMPORT_FINANCE', 'READ_ALL');

-- CreateTable
CREATE TABLE "pillars" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "key" "PillarKey" NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT NOT NULL,
    "sort_order" SMALLINT NOT NULL,
    "score" SMALLINT,
    "now_text" TEXT,
    "target_text" TEXT,
    "next_text" TEXT,
    "status_updated_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pillars_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "secret_hash" TEXT NOT NULL,
    "scopes" "TokenScope"[],
    "allowed_origin" TEXT,
    "last_used_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "api_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pillars_user_id_sort_order_idx" ON "pillars"("user_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "pillars_user_id_key_key" ON "pillars"("user_id", "key");

-- CreateIndex
CREATE INDEX "api_tokens_user_id_created_at_idx" ON "api_tokens"("user_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "pillars" ADD CONSTRAINT "pillars_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §11).
ALTER TABLE "pillars" ADD CONSTRAINT "pillars_score_check" CHECK ("score" BETWEEN 1 AND 10);
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_scopes_check" CHECK ("scopes" IS NOT NULL AND cardinality("scopes") >= 1);
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_allowed_origin_check" CHECK ("allowed_origin" IS NULL OR "allowed_origin" LIKE 'https://%');

-- Existing owners get the 8 default pillars that sign-up now creates (src/server/pillars/defaults.ts).
INSERT INTO "pillars" ("id", "user_id", "key", "name", "icon", "sort_order", "updated_at")
SELECT gen_random_uuid()::text, u."id", d."key"::"PillarKey", d."name", d."icon", d."sort_order", CURRENT_TIMESTAMP
FROM "users" u
CROSS JOIN (VALUES
  ('HEALTH', 'Health', 'heart-pulse', 0),
  ('FINANCE', 'Finance', 'wallet', 1),
  ('CAREER', 'Career', 'briefcase', 2),
  ('BUSINESS', 'Business', 'store', 3),
  ('RELATIONSHIPS', 'Relationships', 'users', 4),
  ('LEARNING', 'Learning', 'book-open', 5),
  ('MIND', 'Mind', 'leaf', 6),
  ('HOME', 'Home', 'house', 7)
) AS d("key", "name", "icon", "sort_order")
ON CONFLICT ("user_id", "key") DO NOTHING;

-- Security (DATABASE §14).
ALTER TABLE "pillars" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "api_tokens" ENABLE ROW LEVEL SECURITY;
