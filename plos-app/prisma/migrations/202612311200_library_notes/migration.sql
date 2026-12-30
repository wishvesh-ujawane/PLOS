-- FR-LIB-01..05 (ADL #68): the Library's notes, decisions and resources.
CREATE TYPE "NoteKind" AS ENUM ('NOTE', 'DECISION', 'RESOURCE');

CREATE TABLE "notes" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "kind" "NoteKind" NOT NULL DEFAULT 'NOTE',
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "url" TEXT,
    "pillar_id" TEXT,
    "options" TEXT,
    "reasoning" TEXT,
    "expected" TEXT,
    "review_on" DATE,
    "use_with_ai" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "notes_user_id_updated_at_idx" ON "notes"("user_id", "updated_at" DESC);

ALTER TABLE "notes" ADD CONSTRAINT "notes_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "notes" ADD CONSTRAINT "notes_pillar_id_fkey"
  FOREIGN KEY ("pillar_id") REFERENCES "pillars"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Security (DATABASE §14).
ALTER TABLE "notes" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "notes" FROM PUBLIC;

-- FR-LIB-03: an Inbox item can also become a Library item.
ALTER TABLE "inbox_items" DROP CONSTRAINT "inbox_items_converted_type_check";
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_converted_type_check"
  CHECK ("converted_type" IS NULL OR "converted_type" IN ('task', 'project', 'note'));
