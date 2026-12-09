import { defineRoute } from "@/lib/http";
import { idParamsSchema, medicationUpdateSchema } from "@/lib/validations/health";
import { deleteMedication, updateMedication } from "@/server/health/medicines";

/** PATCH /api/medications/:id: edit, or stop with `{ active: false }`. */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: medicationUpdateSchema },
  async ({ userId, params, body }) => updateMedication(userId!, params.id, body),
);

/** DELETE /api/medications/:id: removes its dose history too. */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deleteMedication(userId!, params.id),
);
