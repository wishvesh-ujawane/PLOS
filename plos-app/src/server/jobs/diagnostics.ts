import "server-only";
import { isAiConfigured } from "@/server/ai/gateway";
import {
  currentMonth,
  lastAiCall,
  totalUsage,
  usageByFeature,
  type UsageRow,
} from "@/server/ai/usage";
import { listApprovals } from "@/server/approvals/service";
import { lastAppliedAt } from "@/server/imports/service";
import { pendingMemories } from "@/server/memory/service";
import { emailConfigured } from "@/server/notifications/email";
import { healthChecks, type HealthCheck } from "./health";
import { lastBackupAt, lastTickAt, recentFailures } from "./status";

/**
 * Settings → System health (API §7.2, ARCHITECTURE §14, IMPLEMENTATION-PLAN
 * F10): owner-only; dates and counts only, no personal data.
 */
export interface Diagnostics {
  checks: HealthCheck[];
  lastTickAt: string | null;
  lastBackupAt: string | null;
  jobFailures: Array<{ job: string; errorCode: string | null; at: string }>;
  aiUsageThisMonth: Omit<UsageRow, "feature">;
}

export async function getDiagnostics(userId: string, now = new Date()): Promise<Diagnostics> {
  const [
    tick,
    backup,
    failures,
    usage,
    financeImportAt,
    plannerSyncAt,
    aiCall,
    approvals,
    memories,
  ] = await Promise.all([
    lastTickAt(),
    lastBackupAt(),
    recentFailures(userId, now),
    usageByFeature(userId, currentMonth(now)),
    lastAppliedAt(userId, ["FINANCE_CLARITY_CSV"]),
    lastAppliedAt(userId, ["PLANNER_SYNC", "PLANNER_JSON"]),
    lastAiCall(userId),
    listApprovals(userId, { limit: 1 }, now),
    pendingMemories(userId, now),
  ]);
  return {
    checks: healthChecks({
      now,
      financeImportAt,
      plannerSyncAt,
      lastTickAt: tick,
      lastBackupAt: backup,
      jobFailures: failures.length,
      aiConfigured: isAiConfigured(),
      lastAiCall: aiCall,
      emailConfigured: emailConfigured(),
      // `total` counts pending memories too; they get their own row.
      pendingApprovals: approvals.total - memories.length,
      pendingMemories: memories.length,
    }),
    lastTickAt: tick?.toISOString() ?? null,
    lastBackupAt: backup?.toISOString() ?? null,
    jobFailures: failures,
    aiUsageThisMonth: totalUsage(usage),
  };
}
