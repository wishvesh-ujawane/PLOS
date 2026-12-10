import { todayIst } from "@/lib/dates";
import { defineRoute } from "@/lib/http";
import { dosesQuerySchema } from "@/lib/validations/health";
import { dosesOn } from "@/server/health/medicines";

/** GET /api/medications/doses?date: the day's doses with what was recorded. */
export const GET = defineRoute(
  { auth: "session", query: dosesQuerySchema },
  async ({ userId, query }) => dosesOn(userId!, query.date ?? todayIst()),
);
