import { defineRoute, readUploadedText } from "@/lib/http";
import { CSV_MAX_BYTES, createCsvPreview } from "@/server/imports/finance-clarity/pipeline";

/** POST /api/imports/finance-clarity: upload a CSV and get its preview (API §7.11). */
export const POST = defineRoute(
  {
    auth: "session",
    status: 201,
    rateLimit: ({ userId }) => [{ key: `imports:user:${userId}`, limit: 30, windowSeconds: 3600 }],
  },
  async ({ req, userId }) => {
    const { text } = await readUploadedText(req, CSV_MAX_BYTES);
    return createCsvPreview(userId!, text);
  },
);
