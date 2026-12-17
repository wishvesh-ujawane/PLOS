import { defineRoute } from "@/lib/http";
import { downloadQuerySchema } from "@/lib/validations/app-update";
import { downloadLink } from "@/server/app-updates/service";

/**
 * GET /api/ext/v1/app/android/download: a short-lived signed link to one
 * build's APK (API §8.4). The file comes from GitHub, never through this server.
 */
export const GET = defineRoute(
  {
    auth: "mobile",
    query: downloadQuerySchema,
    rateLimit: ({ userId }) => [
      { key: `app-download:user:${userId}`, limit: 10, windowSeconds: 3600 },
    ],
  },
  async ({ query }) => downloadLink(query.versionCode),
);
