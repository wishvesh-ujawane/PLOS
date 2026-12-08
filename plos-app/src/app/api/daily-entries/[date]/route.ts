import { defineRoute } from "@/lib/http";
import { dailyEntrySchema, dateParamsSchema } from "@/lib/validations/journal";
import { getEntry, saveEntry } from "@/server/journal/service";

/** GET /api/daily-entries/:date — the entry, or null (API §7.7). */
export const GET = defineRoute(
  { auth: "session", params: dateParamsSchema },
  async ({ userId, params }) => getEntry(userId!, params.date),
);

/** PUT /api/daily-entries/:date — autosave; stale `expectedUpdatedAt` → 409. */
export const PUT = defineRoute(
  { auth: "session", params: dateParamsSchema, body: dailyEntrySchema },
  async ({ userId, params, body }) => saveEntry(userId!, params.date, body),
);
