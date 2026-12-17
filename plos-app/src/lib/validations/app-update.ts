import { z } from "zod";

/**
 * Android app updates (API §8.4). The response schema is shared so the app
 * checks what the server sends before it downloads or installs anything.
 */
export const downloadQuerySchema = z
  .object({ versionCode: z.coerce.number().int().min(1).max(999_999_999) })
  .strict();

export const latestReleaseSchema = z.discriminatedUnion("status", [
  z
    .object({
      status: z.literal("OK"),
      versionCode: z.number().int().min(1),
      versionName: z.string().min(1).max(50),
      /** Plain text; never rendered as HTML or Markdown. */
      notes: z.string().max(2000),
      sizeBytes: z.number().int().min(1),
      /** Lower-case hex SHA-256 of the APK; the app compares it with the download. */
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      publishedAt: z.string().nullable(),
      minSupportedVersionCode: z.number().int().min(1),
    })
    .strict(),
  // GitHub couldn't be reached, or the server has no valid token.
  z
    .object({ status: z.literal("UNKNOWN"), minSupportedVersionCode: z.number().int().min(1) })
    .strict(),
]);
export type LatestRelease = z.infer<typeof latestReleaseSchema>;

export const downloadLinkSchema = z
  .object({ url: z.string().url().startsWith("https://") })
  .strict();
export type DownloadLink = z.infer<typeof downloadLinkSchema>;
