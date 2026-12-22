import { defineRoute } from "@/lib/http";
import { restoreData } from "@/server/data/restore";
import { readRestoreUpload } from "@/server/data/upload";

/** The restore replaces every table in one transaction. */
export const maxDuration = 300;

/** POST /api/data/restore: an export file + `confirmation: RESTORE` (API §7.18, FR-DAT-02). */
export const POST = defineRoute(
  {
    auth: "session",
    rateLimit: ({ userId }) => [{ key: `restore:user:${userId}`, limit: 3, windowSeconds: 86_400 }],
  },
  async ({ req, userId, session }) => {
    const { bytes, confirmation } = await readRestoreUpload(req);
    return restoreData(userId!, session!.sessionId, bytes, confirmation);
  },
);
