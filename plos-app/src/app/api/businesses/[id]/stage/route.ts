import { defineRoute } from "@/lib/http";
import { idParamsSchema, stageSchema } from "@/lib/validations/business";
import { moveStage } from "@/server/businesses/service";

/** POST /api/businesses/:id/stage: the owner moves the stage (FR-BIZ-02). */
export const POST = defineRoute(
  { auth: "session", params: idParamsSchema, body: stageSchema },
  async ({ userId, params, body }) => moveStage(userId!, params.id, body.stage),
);
