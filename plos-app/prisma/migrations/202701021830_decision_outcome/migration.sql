-- C-03 (FR-LIB-02): what happened when a decision was looked at again, and when.
ALTER TABLE "notes" ADD COLUMN "outcome" TEXT;
ALTER TABLE "notes" ADD COLUMN "reviewed_at" TIMESTAMPTZ(3);
