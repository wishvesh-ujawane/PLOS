-- Phase 6.4: inbox_items (DATABASE §6.12) replaces v1 Idea (PD1: drop + create, no data kept).

-- CreateEnum
CREATE TYPE "InboxState" AS ENUM ('NEW', 'PARKED', 'CONVERTED');

-- DropForeignKey
ALTER TABLE "Idea" DROP CONSTRAINT "Idea_userId_fkey";

-- DropTable
DROP TABLE "Idea";

-- CreateTable
CREATE TABLE "inbox_items" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "state" "InboxState" NOT NULL DEFAULT 'NEW',
    "converted_type" TEXT,
    "converted_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inbox_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inbox_items_user_id_state_created_at_idx" ON "inbox_items"("user_id", "state", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §6.12, §11.2).
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_conversion_check" CHECK (("state" = 'CONVERTED') = ("converted_type" IS NOT NULL));
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_converted_type_check" CHECK ("converted_type" IS NULL OR "converted_type" IN ('task', 'project'));

-- Security (DATABASE §14).
ALTER TABLE "inbox_items" ENABLE ROW LEVEL SECURITY;
