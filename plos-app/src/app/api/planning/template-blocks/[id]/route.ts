import { defineRoute } from "@/lib/http";
import { idParamsSchema, templateBlockUpdateSchema } from "@/lib/validations/planning";
import { deleteTemplateBlock, updateTemplateBlock } from "@/server/planning/service";

/** PATCH /api/planning/template-blocks/:id (API §7.8). */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: templateBlockUpdateSchema },
  async ({ userId, params, body }) => updateTemplateBlock(userId!, params.id, body),
);

/** DELETE /api/planning/template-blocks/:id — days already created keep their copy. */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deleteTemplateBlock(userId!, params.id),
);
