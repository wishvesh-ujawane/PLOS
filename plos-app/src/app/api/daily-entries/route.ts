import { defineRoute } from "@/lib/http";
import { entriesQuerySchema } from "@/lib/validations/journal";
import { listEntries } from "@/server/journal/service";

/** GET /api/daily-entries?from&to — at most 31 days, oldest first (API §7.7). */
export const GET = defineRoute(
  { auth: "session", query: entriesQuerySchema },
  async ({ userId, query }) => listEntries(userId!, query.from, query.to),
);
