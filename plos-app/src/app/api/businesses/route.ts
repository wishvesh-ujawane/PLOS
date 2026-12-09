import { defineRoute, withMeta } from "@/lib/http";
import { businessCreateSchema, businessesQuerySchema } from "@/lib/validations/business";
import { createBusiness, listBusinesses } from "@/server/businesses/service";

/** GET /api/businesses: each with stage, north-star KPI, 30-day profit; `meta.secondIncome` (API §7.12). */
export const GET = defineRoute(
  { auth: "session", query: businessesQuerySchema },
  async ({ userId, query }) => {
    const { items, secondIncome } = await listBusinesses(userId!, {
      archived: query.archived === "true",
    });
    return withMeta(items, { secondIncome });
  },
);

/** POST /api/businesses: starts at Idea with its default checklist; links `#biz-<slug>` rows. */
export const POST = defineRoute(
  { auth: "session", body: businessCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => createBusiness(userId!, body),
);
