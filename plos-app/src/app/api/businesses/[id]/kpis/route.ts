import { defineRoute } from "@/lib/http";
import { idParamsSchema, kpiCreateSchema } from "@/lib/validations/business";
import { createKpi } from "@/server/businesses/kpis";

/** POST /api/businesses/:id/kpis: at most 5 active KPIs, else 409 (FR-BIZ-03). */
export const POST = defineRoute(
  { auth: "session", params: idParamsSchema, body: kpiCreateSchema, status: 201, idempotent: true },
  async ({ userId, params, body }) => createKpi(userId!, params.id, body),
);
