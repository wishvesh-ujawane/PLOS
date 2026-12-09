import { defineRoute } from "@/lib/http";
import { checklistUpdateSchema, idParamsSchema } from "@/lib/validations/business";
import { deleteChecklistItem, updateChecklistItem } from "@/server/businesses/service";

/** PATCH /api/checklist-items/:id: edit, or tick with `{ done: true }`. */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: checklistUpdateSchema },
  async ({ userId, params, body }) => updateChecklistItem(userId!, params.id, body),
);

/** DELETE /api/checklist-items/:id */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deleteChecklistItem(userId!, params.id),
);
