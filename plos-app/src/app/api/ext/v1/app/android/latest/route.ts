import { defineRoute } from "@/lib/http";
import { latestRelease } from "@/server/app-updates/service";

/**
 * GET /api/ext/v1/app/android/latest: the newest Android build of this
 * server's channel (API §8.4). Open to old app versions, so they can update.
 */
export const GET = defineRoute(
  {
    auth: "mobile",
    rateLimit: ({ userId }) => [
      { key: `app-latest:user:${userId}`, limit: 30, windowSeconds: 3600 },
    ],
  },
  async () => latestRelease(),
);
