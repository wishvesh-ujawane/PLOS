import { defineRoute } from "@/lib/http";
import { inboxParamsSchema, inboxUpdateSchema } from "@/lib/validations/inbox";
import { deleteItem, getItem, updateItem } from "@/server/inbox/service";

/** GET /api/inbox/:id — the item with all of its text (API §7.6). */
export const GET = defineRoute(
  { auth: "session", params: inboxParamsSchema },
  async ({ userId, params }) => getItem(userId!, params.id),
);

/** PATCH /api/inbox/:id — edit or park (API §7.6). */
export const PATCH = defineRoute(
  { auth: "session", params: inboxParamsSchema, body: inboxUpdateSchema },
  async ({ userId, params, body }) => updateItem(userId!, params.id, body),
);

/** DELETE /api/inbox/:id */
export const DELETE = defineRoute(
  { auth: "session", params: inboxParamsSchema },
  async ({ userId, params }) => deleteItem(userId!, params.id),
);
