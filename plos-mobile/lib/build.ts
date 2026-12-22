import Constants from "expo-constants";
import { z } from "zod";

/**
 * Values fixed when the app is built (app.config.ts, ARCHITECTURE §19.4). The
 * API address comes from the build environment and is never written in source.
 */
const extraSchema = z.object({
  apiUrl: z.string(),
  channel: z.enum(["stage", "production"]),
  versionCode: z.number().int().min(1),
  applicationId: z.string().min(1),
});

export interface BuildInfo {
  apiUrl: string;
  channel: "stage" | "production";
  versionCode: number;
  versionName: string;
  /** The Android package name, for the "install unknown apps" setting. */
  applicationId: string;
}

export function readBuildInfo(extra: unknown, version: string | undefined): BuildInfo {
  return { ...extraSchema.parse(extra), versionName: version ?? "0.0.0" };
}

export const build: BuildInfo = readBuildInfo(
  Constants.expoConfig?.extra,
  Constants.expoConfig?.version,
);
