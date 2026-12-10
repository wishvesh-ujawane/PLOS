import { defineRoute } from "@/lib/http";
import { blockCreateSchema, dateParamsSchema } from "@/lib/validations/planning";
import { createBlock } from "@/server/planning/service";

/** POST /api/planning/days/:date/blocks (API §7.8). */
export const POST = defineRoute(
  {
    auth: "session",
    params: dateParamsSchema,
    body: blockCreateSchema,
    status: 201,
    idempotent: true,
  },
  async ({ userId, params, body }) => createBlock(userId!, params.date, body),
);
