import { defineRoute, withMeta } from "@/lib/http";
import { importListQuerySchema } from "@/lib/validations/finance";
import { listImports } from "@/server/imports/service";

/** GET /api/imports: import history, newest first, without preview data (API §7.11). */
export const GET = defineRoute(
  { auth: "session", query: importListQuerySchema },
  async ({ userId, query }) => {
    const { items, nextCursor } = await listImports(userId!, query);
    return withMeta(items, { nextCursor });
  },
);
