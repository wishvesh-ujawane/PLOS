import { defineRoute, withMeta } from "@/lib/http";
import { inboxCreateSchema, inboxQuerySchema } from "@/lib/validations/inbox";
import { captureItem, listInbox } from "@/server/inbox/service";

/** GET /api/inbox?state=NEW|PARKED — newest first, paginated (API §7.6). */
export const GET = defineRoute(
  { auth: "session", query: inboxQuerySchema },
  async ({ userId, query }) => {
    const { items, nextCursor, total } = await listInbox(userId!, query);
    return withMeta(items, { nextCursor, total });
  },
);

/** POST /api/inbox — one-line capture (PRD FR-INB-01). */
export const POST = defineRoute(
  { auth: "session", body: inboxCreateSchema, status: 201, idempotent: true },
  async ({ userId, body }) => captureItem(userId!, body.content),
);
