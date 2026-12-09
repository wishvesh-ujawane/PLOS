import { defineRoute } from "@/lib/http";
import { checkupCreateSchema } from "@/lib/validations/health";
import { createCheckup, listCheckups } from "@/server/health/checkups";

/** GET /api/checkups: soonest due first (API §7.13). */
export const GET = defineRoute({ auth: "session" }, async ({ userId }) => listCheckups(userId!));

/** POST /api/checkups: the next due date follows last done + interval unless given. */
export const POST = defineRoute(
  { auth: "session", body: checkupCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => createCheckup(userId!, body),
);
