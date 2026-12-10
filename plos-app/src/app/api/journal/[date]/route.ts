import { defineRoute } from "@/lib/http";
import { dateParamsSchema, journalSchema } from "@/lib/validations/journal";
import { getJournal, saveJournal } from "@/server/journal/service";

/** GET /api/journal/:date — the journal, or null (API §7.7). */
export const GET = defineRoute(
  { auth: "session", params: dateParamsSchema },
  async ({ userId, params }) => getJournal(userId!, params.date),
);

/** PUT /api/journal/:date — autosave of Tiptap JSON (≤ 200 KB); stale `expectedUpdatedAt` → 409. */
export const PUT = defineRoute(
  { auth: "session", params: dateParamsSchema, body: journalSchema },
  async ({ userId, params, body }) => saveJournal(userId!, params.date, body),
);
