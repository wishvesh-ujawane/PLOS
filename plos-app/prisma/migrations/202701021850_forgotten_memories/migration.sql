-- C-07 (ADL #73): a deleted memory isn't proposed again from the same source. Only a one-way
-- SHA-256 of its words is kept, never the words.
CREATE TABLE "forgotten_memories" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "source_type" "SourceType" NOT NULL,
    "source_id" TEXT NOT NULL,
    "content_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "forgotten_memories_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "forgotten_memories_source_key"
  ON "forgotten_memories"("user_id", "source_type", "source_id", "content_hash");

ALTER TABLE "forgotten_memories" ADD CONSTRAINT "forgotten_memories_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "forgotten_memories" ADD CONSTRAINT "forgotten_memories_content_hash_check"
  CHECK ("content_hash" ~ '^[0-9a-f]{64}$');

-- Security (DATABASE §14).
ALTER TABLE "forgotten_memories" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "forgotten_memories" FROM PUBLIC;
