import { defineRoute, readUploadedText } from "@/lib/http";
import { RESTORE_MAX_BYTES, restoreData } from "@/server/data/restore";

/** The restore replaces every table in one transaction. */
export const maxDuration = 300;

/** POST /api/data/restore: an export file + `confirmation: RESTORE` (API §7.18, FR-DAT-02). */
export const POST = defineRoute(
  {
    auth: "session",
    rateLimit: ({ userId }) => [{ key: `restore:user:${userId}`, limit: 3, windowSeconds: 86_400 }],
  },
  async ({ req, userId, session }) => {
    const { text, fields } = await readUploadedText(req, RESTORE_MAX_BYTES);
    return restoreData(userId!, session!.sessionId, text, fields.confirmation);
  },
);
