import { defineRoute } from "@/lib/http";
import { templateBlockCreateSchema, workModeParamsSchema } from "@/lib/validations/planning";
import { createTemplateBlock } from "@/server/planning/service";

/** POST /api/planning/templates/:workMode/blocks (API §7.8). */
export const POST = defineRoute(
  {
    auth: "session",
    params: workModeParamsSchema,
    body: templateBlockCreateSchema,
    status: 201,
    idempotent: true,
  },
  async ({ userId, params, body }) => createTemplateBlock(userId!, params.workMode, body),
);
