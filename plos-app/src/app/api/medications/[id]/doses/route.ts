import { defineRoute } from "@/lib/http";
import { doseSchema, idParamsSchema } from "@/lib/validations/health";
import { recordDose } from "@/server/health/medicines";

/** PUT /api/medications/:id/doses: taken or skipped for one scheduled time. */
export const PUT = defineRoute(
  { auth: "session", params: idParamsSchema, body: doseSchema },
  async ({ userId, params, body }) => recordDose(userId!, params.id, body),
);
