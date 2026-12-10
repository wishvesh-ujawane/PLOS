import { defineRoute } from "@/lib/http";
import { checklistCreateSchema, idParamsSchema } from "@/lib/validations/business";
import { addChecklistItem } from "@/server/businesses/service";

/** POST /api/businesses/:id/checklist: add a step to a stage's checklist. */
export const POST = defineRoute(
  {
    auth: "session",
    params: idParamsSchema,
    body: checklistCreateSchema,
    status: 201,
    idempotent: true,
  },
  async ({ userId, params, body }) => addChecklistItem(userId!, params.id, body),
);
