import { defineRoute } from "@/lib/http";
import { idParamsSchema, kpiUpdateSchema } from "@/lib/validations/business";
import { deleteKpi, updateKpi } from "@/server/businesses/kpis";

/** PATCH /api/kpis/:id: edit, or archive with `{ archived: true }`. */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: kpiUpdateSchema },
  async ({ userId, params, body }) => updateKpi(userId!, params.id, body),
);

/** DELETE /api/kpis/:id: removes its weekly values too. */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deleteKpi(userId!, params.id),
);
