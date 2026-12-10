-- F7: checkable "done" criteria for goals (DATABASE §6.15a). Goal milestones
-- become open criteria; goals.milestones is no longer written and is dropped
-- in the Phase 14 contract migration (expand -> contract, DATABASE §17.1).
CREATE TABLE "goal_criteria" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "goal_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "met_at" TIMESTAMPTZ(3),
    "sort_order" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "goal_criteria_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "goal_criteria_goal_id_sort_order_idx" ON "goal_criteria"("goal_id", "sort_order");

CREATE INDEX "goal_criteria_user_id_idx" ON "goal_criteria"("user_id");

ALTER TABLE "goal_criteria" ADD CONSTRAINT "goal_criteria_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "goal_criteria" ADD CONSTRAINT "goal_criteria_goal_id_fkey" FOREIGN KEY ("goal_id") REFERENCES "goals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECKs Prisma can't express.
ALTER TABLE "goal_criteria" ADD CONSTRAINT "goal_criteria_text_check" CHECK (char_length("text") BETWEEN 1 AND 200);

-- Security (DATABASE §14).
ALTER TABLE "goal_criteria" ENABLE ROW LEVEL SECURITY;

-- Backfill: each existing milestone becomes an open criterion, in order.
INSERT INTO "goal_criteria" ("id", "user_id", "goal_id", "text", "sort_order", "updated_at")
SELECT 'gc' || md5(g."id" || ':' || m.n::text), g."user_id", g."id", left(btrim(m.text), 200), (m.n - 1)::smallint, CURRENT_TIMESTAMP
FROM "goals" g
CROSS JOIN LATERAL unnest(g."milestones") WITH ORDINALITY AS m(text, n)
WHERE btrim(m.text) <> '';