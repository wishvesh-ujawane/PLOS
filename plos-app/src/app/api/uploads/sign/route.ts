import { defineRoute } from "@/lib/http";
import { uploadSignSchema } from "@/lib/validations/focus";
import { signVisionUpload } from "@/server/focus/service";

/** POST /api/uploads/sign — a 60 s signed upload URL (API §7.4); 60 per hour (API §11). */
export const POST = defineRoute(
  {
    auth: "session",
    body: uploadSignSchema,
    rateLimit: ({ userId }) => [{ key: `uploads:user:${userId}`, limit: 60, windowSeconds: 3600 }],
  },
  async ({ userId, body }) => signVisionUpload(userId!, body),
);
