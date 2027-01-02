import { defineRoute, withMeta } from "@/lib/http";
import { searchQuerySchema } from "@/lib/validations/search";
import { search } from "@/server/search/service";

/** GET /api/search: one text search across the owner's records (API §7.6a). */
export const GET = defineRoute(
  { auth: "session", query: searchQuerySchema },
  async ({ userId, query }) => {
    const { results, partial } = await search(userId!, query.q);
    return withMeta(results, { partial });
  },
);
