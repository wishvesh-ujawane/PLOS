import { STALE_IMPORT_DAYS } from "@/server/nudges/finance-rules";

/**
 * System health (IMPLEMENTATION-PLAN F10, ARCHITECTURE §14). Pure: the
 * diagnostics service gathers the facts and this marks each check OK,
 * WARN or OFF. OFF means the feature isn't set up yet, not that it failed.
 */
export const TICK_STALE_MS = 30 * 60 * 1000;
export const BACKUP_STALE_MS = 35 * 24 * 60 * 60 * 1000;
export const PLANNER_SYNC_STALE_DAYS = 31;
const AI_ERROR_WINDOW_MS = 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const HEALTH_KEYS = [
  "finance_import",
  "planner_sync",
  "scheduler",
  "backup",
  "ai",
  "email",
  "approvals",
  "memories",
] as const;
export type HealthKey = (typeof HEALTH_KEYS)[number];
export type HealthStatus = "OK" | "WARN" | "OFF";

export interface HealthCheck {
  key: HealthKey;
  status: HealthStatus;
  /** When the thing last happened (import, sync, tick, backup, AI call). */
  at: string | null;
  /** Failures or items waiting, where that's what the check counts. */
  count: number | null;
}

export interface HealthFacts {
  now: Date;
  financeImportAt: Date | null;
  plannerSyncAt: Date | null;
  lastTickAt: Date | null;
  lastBackupAt: Date | null;
  jobFailures: number;
  aiConfigured: boolean;
  lastAiCall: { at: Date; ok: boolean } | null;
  emailConfigured: boolean;
  pendingApprovals: number;
  pendingMemories: number;
}

const iso = (d: Date | null) => d?.toISOString() ?? null;
const olderThan = (d: Date, now: Date, ms: number) => now.getTime() - d.getTime() > ms;

function importCheck(key: HealthKey, at: Date | null, now: Date, days: number): HealthCheck {
  if (!at) return { key, status: "OFF", at: null, count: null };
  return {
    key,
    status: olderThan(at, now, days * DAY_MS) ? "WARN" : "OK",
    at: iso(at),
    count: null,
  };
}

const waiting = (key: HealthKey, count: number): HealthCheck => ({
  key,
  status: count > 0 ? "WARN" : "OK",
  at: null,
  count,
});

export function healthChecks(f: HealthFacts): HealthCheck[] {
  const { now } = f;
  const scheduler: HealthCheck = !f.lastTickAt
    ? { key: "scheduler", status: "OFF", at: null, count: f.jobFailures }
    : {
        key: "scheduler",
        status: olderThan(f.lastTickAt, now, TICK_STALE_MS) || f.jobFailures > 0 ? "WARN" : "OK",
        at: iso(f.lastTickAt),
        count: f.jobFailures,
      };
  // Backups are only expected once a scheduler runs (same rule as the Board alert).
  const backup: HealthCheck = !f.lastTickAt
    ? { key: "backup", status: "OFF", at: iso(f.lastBackupAt), count: null }
    : {
        key: "backup",
        status: !f.lastBackupAt || olderThan(f.lastBackupAt, now, BACKUP_STALE_MS) ? "WARN" : "OK",
        at: iso(f.lastBackupAt),
        count: null,
      };
  const aiFailing =
    f.lastAiCall !== null &&
    !f.lastAiCall.ok &&
    !olderThan(f.lastAiCall.at, now, AI_ERROR_WINDOW_MS);
  const ai: HealthCheck = {
    key: "ai",
    status: !f.aiConfigured ? "OFF" : aiFailing ? "WARN" : "OK",
    at: iso(f.lastAiCall?.at ?? null),
    count: null,
  };
  return [
    importCheck("finance_import", f.financeImportAt, now, STALE_IMPORT_DAYS),
    importCheck("planner_sync", f.plannerSyncAt, now, PLANNER_SYNC_STALE_DAYS),
    scheduler,
    backup,
    ai,
    { key: "email", status: f.emailConfigured ? "OK" : "OFF", at: null, count: null },
    waiting("approvals", f.pendingApprovals),
    waiting("memories", f.pendingMemories),
  ];
}
