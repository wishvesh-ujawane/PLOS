import { defineRoute } from "@/lib/http";
import { businessUpdateSchema, idParamsSchema } from "@/lib/validations/business";
import { deleteBusiness, getBusiness, updateBusiness } from "@/server/businesses/service";

/** GET /api/businesses/:id: checklist, KPIs with recent weeks, profit and loss, links. */
export const GET = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => getBusiness(userId!, params.id),
);

/** PATCH /api/businesses/:id: edit, or archive with `{ archived: true }`. */
export const PATCH = defineRoute(
  { auth: "session", params: idParamsSchema, body: businessUpdateSchema },
  async ({ userId, params, body }) => updateBusiness(userId!, params.id, body),
);

/** DELETE /api/businesses/:id: tasks, projects and transactions stay, unlinked. */
export const DELETE = defineRoute(
  { auth: "session", params: idParamsSchema },
  async ({ userId, params }) => deleteBusiness(userId!, params.id),
);
