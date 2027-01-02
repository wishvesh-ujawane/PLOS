import { defineRoute } from "@/lib/http";
import { attachmentParamsSchema } from "@/lib/validations/attachment";
import { readPictureText } from "@/server/attachments/picture-text";

/** A large picture can take the model a while, with one retry. */
export const maxDuration = 150;

/** POST /api/attachments/:id/read-text: the owner asks the AI to read a picture (API §7.6c). */
export const POST = defineRoute(
  {
    auth: "session",
    params: attachmentParamsSchema,
    rateLimit: ({ userId }) => [{ key: `ai:user:${userId}`, limit: 20, windowSeconds: 3600 }],
  },
  async ({ userId, params }) => readPictureText(userId!, params.id),
);
