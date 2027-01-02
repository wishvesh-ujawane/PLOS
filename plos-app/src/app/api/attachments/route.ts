import { defineRoute } from "@/lib/http";
import { attachmentCreateSchema } from "@/lib/validations/attachment";
import { attachFile } from "@/server/attachments/service";

/** The text of an attached PDF is read after the reply, in the same function. */
export const maxDuration = 60;

/** POST /api/attachments: keeps an uploaded file with an Inbox or Library item (API §7.6c). */
export const POST = defineRoute(
  { auth: "session", body: attachmentCreateSchema, status: 201 },
  async ({ userId, body }) => attachFile(userId!, body),
);
