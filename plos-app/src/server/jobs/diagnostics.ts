import "server-only";
import { currentMonth, totalUsage, usageByFeature, type UsageRow } from "@/server/ai/usage";
import { lastBackupAt, lastTickAt, recentFailures } from "./status";

/** Settings → Diagnostics (API §7.2, ARCHITECTURE §14): owner-only, no personal data. */
export interface Diagnostics {
  lastTickAt: string | null;
  lastBackupAt: string | null;
  jobFailures: Array<{ job: string; errorCode: string | null; at: string }>;
  aiUsageThisMonth: Omit<UsageRow, "feature">;
}

export async function getDiagnostics(userId: string, now = new Date()): Promise<Diagnostics> {
  const [tick, backup, failures, usage] = await Promise.all([
    lastTickAt(),
    lastBackupAt(),
    recentFailures(userId, now),
    usageByFeature(userId, currentMonth(now)),
  ]);
  return {
    lastTickAt: tick?.toISOString() ?? null,
    lastBackupAt: backup?.toISOString() ?? null,
    jobFailures: failures,
    aiUsageThisMonth: totalUsage(usage),
  };
}
