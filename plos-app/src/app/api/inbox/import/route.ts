import { defineRoute } from "@/lib/http";
import { inboxImportSchema } from "@/lib/validations/inbox";
import { importItems } from "@/server/inbox/service";

/** POST /api/inbox/import: a batch of notes from exported files (API §7.6). */
export const POST = defineRoute(
  { auth: "session", body: inboxImportSchema },
  async ({ userId, body }) => importItems(userId!, body.items),
);
