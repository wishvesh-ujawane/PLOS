import { defineRoute } from "@/lib/http";
import { testSchema } from "@/lib/validations/notifications";
import { sendTest } from "@/server/notifications/devices";

/** POST /api/notifications/test: a test notification now, by push or email (API §7.17). */
export const POST = defineRoute(
  {
    auth: "session",
    body: testSchema,
    rateLimit: ({ userId }) => [
      { key: `notify-test:user:${userId}`, limit: 5, windowSeconds: 3600 },
    ],
  },
  async ({ userId, body }) => sendTest(userId!, body),
);
