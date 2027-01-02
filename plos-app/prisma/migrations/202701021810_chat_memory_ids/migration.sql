-- C-05 (FR-MEM-04): which memories a reply was given, and when the owner last said one is still true.
ALTER TABLE "chat_messages" ADD COLUMN "memory_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ai_memories" ADD COLUMN "checked_at" TIMESTAMPTZ(3);
