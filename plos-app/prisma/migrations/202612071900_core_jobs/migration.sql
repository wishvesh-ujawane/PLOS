-- Phase 5.4: jobs framework (DATABASE §10.4).

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('RUNNING', 'SUCCEEDED', 'FAILED');

-- CreateTable
CREATE TABLE "job_runs" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "job" TEXT NOT NULL,
    "user_id" TEXT,
    "status" "JobStatus" NOT NULL,
    "attempts" SMALLINT NOT NULL DEFAULT 1,
    "counts" JSONB,
    "error_code" TEXT,
    "started_at" TIMESTAMPTZ(3) NOT NULL,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "job_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "job_runs_key_key" ON "job_runs"("key");

-- CreateIndex
CREATE INDEX "job_runs_job_started_at_idx" ON "job_runs"("job", "started_at" DESC);

-- CreateIndex
CREATE INDEX "job_runs_user_id_idx" ON "job_runs"("user_id");

-- AddForeignKey
ALTER TABLE "job_runs" ADD CONSTRAINT "job_runs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §10.4, §11.2).
ALTER TABLE "job_runs" ADD CONSTRAINT "job_runs_attempts_check" CHECK ("attempts" BETWEEN 1 AND 3);

-- Security (DATABASE §14).
ALTER TABLE "job_runs" ENABLE ROW LEVEL SECURITY;
