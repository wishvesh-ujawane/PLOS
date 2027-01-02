import { defineRoute } from "@/lib/http";
import { uploadSignSchema } from "@/lib/validations/attachment";
import { signAttachmentUpload } from "@/server/attachments/service";
import { signVisionUpload } from "@/server/focus/service";

/**
 * POST /api/uploads/sign — a 60 s signed upload URL (API §7.4); 60 per hour (API §11).
 * No `Idempotency-Key`: a replayed URL would already have expired.
 */
export const POST = defineRoute(
  {
    auth: "session",
    body: uploadSignSchema,
    idempotent: false,
    rateLimit: ({ userId }) => [{ key: `uploads:user:${userId}`, limit: 60, windowSeconds: 3600 }],
  },
  async ({ userId, body }) =>
    body.kind === "ATTACHMENT"
      ? signAttachmentUpload(userId!, body)
      : signVisionUpload(userId!, body),
);
