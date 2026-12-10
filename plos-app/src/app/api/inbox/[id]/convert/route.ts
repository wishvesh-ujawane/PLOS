import { defineRoute } from "@/lib/http";
import { inboxConvertSchema, inboxParamsSchema } from "@/lib/validations/inbox";
import { convertItem } from "@/server/inbox/service";

/** POST /api/inbox/:id/convert — `{ to: "TASK" | "PROJECT", fields }` (API §7.6). */
export const POST = defineRoute(
  { auth: "session", params: inboxParamsSchema, body: inboxConvertSchema },
  async ({ userId, params, body }) => convertItem(userId!, params.id, body),
);
