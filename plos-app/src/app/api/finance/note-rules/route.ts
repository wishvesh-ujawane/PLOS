import { defineRoute } from "@/lib/http";
import { noteRuleCreateSchema } from "@/lib/validations/finance";
import { createNoteRule, listNoteRules } from "@/server/finance/categories";

/** GET /api/finance/note-rules: v1 CSV note rules (FR-FIN-03). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => listNoteRules(userId!));

/** POST /api/finance/note-rules */
export const POST = defineRoute(
  { auth: "session", body: noteRuleCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => createNoteRule(userId!, body),
);
