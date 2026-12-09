import { defineRoute, readUploadedText } from "@/lib/http";
import { LIFEBOARD_MAX_BYTES, createLifeBoardPreview } from "@/server/imports/lifeboard/service";

/** POST /api/imports/lifeboard: upload a Life-Board backup and get its preview (API §7.11). */
export const POST = defineRoute(
  {
    auth: "session",
    status: 201,
    rateLimit: ({ userId }) => [{ key: `imports:user:${userId}`, limit: 30, windowSeconds: 3600 }],
  },
  async ({ req, userId }) => {
    const { text } = await readUploadedText(req, LIFEBOARD_MAX_BYTES);
    return createLifeBoardPreview(userId!, text);
  },
);
