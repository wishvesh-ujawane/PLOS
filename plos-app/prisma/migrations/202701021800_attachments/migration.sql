-- FR-ATT-01..04 (story B-01): photos and PDFs kept with an Inbox or Library item.
-- The bytes are in the private Storage bucket; a row holds what's needed to show and open one.
CREATE TABLE "attachments" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "inbox_item_id" TEXT,
    "note_id" TEXT,
    "name" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "path" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "attachments_path_key" ON "attachments"("path");
CREATE INDEX "attachments_user_id_idx" ON "attachments"("user_id");
CREATE INDEX "attachments_inbox_item_id_idx" ON "attachments"("inbox_item_id");
CREATE INDEX "attachments_note_id_idx" ON "attachments"("note_id");

ALTER TABLE "attachments" ADD CONSTRAINT "attachments_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_inbox_item_id_fkey"
  FOREIGN KEY ("inbox_item_id") REFERENCES "inbox_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_note_id_fkey"
  FOREIGN KEY ("note_id") REFERENCES "notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECKs Prisma can't express (DATABASE §11.2).
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_one_parent_check"
  CHECK (("inbox_item_id" IS NULL) <> ("note_id" IS NULL));
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_path_check"
  CHECK ("path" LIKE "user_id" || '/files/%' AND "path" NOT LIKE '%..%');
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_size_bytes_check" CHECK ("size_bytes" > 0);

-- Security (DATABASE §14).
ALTER TABLE "attachments" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "attachments" FROM PUBLIC;
