-- FR-LNK-01..03 (ADL #71): links between any two of the owner's records. The ends are
-- polymorphic, so they have no foreign keys: the services remove them on delete.
CREATE TABLE "links" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "from_type" TEXT NOT NULL,
    "from_id" TEXT NOT NULL,
    "to_type" TEXT NOT NULL,
    "to_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "links_pkey" PRIMARY KEY ("id")
);

-- Serves the "from" side; the order CHECK below makes it one row per pair in either direction.
CREATE UNIQUE INDEX "links_user_id_from_type_from_id_to_type_to_id_key"
  ON "links"("user_id", "from_type", "from_id", "to_type", "to_id");
CREATE INDEX "links_user_id_to_type_to_id_idx" ON "links"("user_id", "to_type", "to_id");

ALTER TABLE "links" ADD CONSTRAINT "links_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "links" ADD CONSTRAINT "links_from_type_check"
  CHECK ("from_type" IN ('task', 'project', 'goal', 'person', 'business', 'note', 'journal', 'inbox'));
ALTER TABLE "links" ADD CONSTRAINT "links_to_type_check"
  CHECK ("to_type" IN ('task', 'project', 'goal', 'person', 'business', 'note', 'journal', 'inbox'));
-- The one stored order (server/links/rules.ts): by type, then id, byte by byte. It also
-- refuses a record linked to itself.
ALTER TABLE "links" ADD CONSTRAINT "links_pair_order_check"
  CHECK ("from_type" COLLATE "C" < "to_type" COLLATE "C"
    OR ("from_type" = "to_type" AND "from_id" COLLATE "C" < "to_id" COLLATE "C"));

-- Security (DATABASE §14).
ALTER TABLE "links" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "links" FROM PUBLIC;
