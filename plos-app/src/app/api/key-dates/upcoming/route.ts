import { defineRoute } from "@/lib/http";
import { upcomingQuerySchema } from "@/lib/validations/relations";
import { upcomingKeyDates } from "@/server/relations/service";

/** GET /api/key-dates/upcoming?days=14|30 (default 30) — soonest first (API §7.14). */
export const GET = defineRoute(
  { auth: "session", query: upcomingQuerySchema },
  async ({ userId, query }) => upcomingKeyDates(userId!, Number(query.days ?? "30")),
);
