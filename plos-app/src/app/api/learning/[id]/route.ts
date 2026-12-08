import { defineRoute } from "@/lib/http";
import { learningParamsSchema, learningUpdateSchema } from "@/lib/validations/learning";
import { deleteLearning, updateLearning } from "@/server/learning/service";

/** PATCH /api/learning/:id (API §7.14). */
export const PATCH = defineRoute(
  { auth: "session", params: learningParamsSchema, body: learningUpdateSchema },
  async ({ userId, params, body }) => updateLearning(userId!, params.id, body),
);

/** DELETE /api/learning/:id */
export const DELETE = defineRoute(
  { auth: "session", params: learningParamsSchema },
  async ({ userId, params }) => deleteLearning(userId!, params.id),
);
