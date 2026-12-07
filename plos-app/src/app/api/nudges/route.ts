import { defineRoute, withMeta } from "@/lib/http";
import { nudgesQuerySchema } from "@/lib/validations/nudge";
import { listOpenNudges } from "@/server/nudges/service";

/** GET /api/nudges — open nudges, most severe first (API §7.3). */
export const GET = defineRoute(
  { auth: "session", query: nudgesQuerySchema },
  async ({ userId, query }) => {
    const { items, total } = await listOpenNudges(userId!, { limit: query.limit });
    return withMeta(items, { total });
  },
);
