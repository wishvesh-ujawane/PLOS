-- Phase 6.7: focuses and visions (DATABASE §6.2–6.3).

-- CreateEnum
CREATE TYPE "FocusStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'ABANDONED');

-- CreateTable
CREATE TABLE "focuses" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "why" TEXT,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "status" "FocusStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "focuses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "icon" TEXT,
    "image_path" TEXT,
    "target_date" DATE,
    "sort_order" SMALLINT NOT NULL,
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "visions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "focuses_user_id_start_date_idx" ON "focuses"("user_id", "start_date" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "focuses_one_active" ON "focuses"("user_id") WHERE (status = 'ACTIVE');

-- CreateIndex
CREATE INDEX "visions_user_id_sort_order_idx" ON "visions"("user_id", "sort_order");

-- AddForeignKey
ALTER TABLE "focuses" ADD CONSTRAINT "focuses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visions" ADD CONSTRAINT "visions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §6.2, §6.3, §11.2).
ALTER TABLE "focuses" ADD CONSTRAINT "focuses_ninety_days_check" CHECK ("end_date" = "start_date" + 89);
ALTER TABLE "visions" ADD CONSTRAINT "visions_image_path_check" CHECK ("image_path" IS NULL OR "image_path" LIKE "user_id" || '/vision/%');

-- Security (DATABASE §14).
ALTER TABLE "focuses" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "visions" ENABLE ROW LEVEL SECURITY;
