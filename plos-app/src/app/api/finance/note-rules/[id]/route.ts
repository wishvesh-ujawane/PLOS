import { defineRoute } from "@/lib/http";
import { idParamsSchema, noteRuleUpdateSchema } from "@/lib/validations/finance";
import { deleteNoteRule, updateNoteRule } from "@/server/finance/categories";

/** PATCH /api/finance/note-rules/:id */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: noteRuleUpdateSchema },
  async ({ userId, params, body }) => updateNoteRule(userId!, params.id, body),
);

/** DELETE /api/finance/note-rules/:id */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deleteNoteRule(userId!, params.id),
);
