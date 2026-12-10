import { describe, expect, it } from "vitest";
import { healthChecks, type HealthFacts } from "./health";

const now = new Date("2026-12-16T06:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms);
const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

const facts = (over: Partial<HealthFacts> = {}): HealthFacts => ({
  now,
  financeImportAt: ago(2 * DAY),
  plannerSyncAt: ago(10 * DAY),
  lastTickAt: ago(5 * MIN),
  lastBackupAt: ago(3 * DAY),
  jobFailures: 0,
  aiConfigured: true,
  lastAiCall: { at: ago(MIN), ok: true },
  emailConfigured: true,
  pendingApprovals: 0,
  pendingMemories: 0,
  ...over,
});

const statusOf = (f: HealthFacts) =>
  Object.fromEntries(healthChecks(f).map((c) => [c.key, c.status]));

describe("system health checks (F10)", () => {
  it("is all OK when everything is set up and recent", () => {
    expect(Object.values(statusOf(facts()))).toEqual(Array(8).fill("OK"));
  });

  it("marks features that aren't set up as OFF, not failing", () => {
    const s = statusOf(
      facts({
        financeImportAt: null,
        plannerSyncAt: null,
        lastTickAt: null,
        lastBackupAt: null,
        aiConfigured: false,
        lastAiCall: null,
        emailConfigured: false,
      }),
    );
    expect(s).toMatchObject({
      finance_import: "OFF",
      planner_sync: "OFF",
      scheduler: "OFF",
      backup: "OFF",
      ai: "OFF",
      email: "OFF",
    });
  });

  it("warns on stale imports, stopped or failing jobs, and old or missing backups", () => {
    expect(
      statusOf(
        facts({
          financeImportAt: ago(8 * DAY),
          plannerSyncAt: ago(31 * DAY),
          lastTickAt: ago(31 * MIN),
          lastBackupAt: null,
        }),
      ),
    ).toMatchObject({
      finance_import: "WARN",
      planner_sync: "WARN",
      scheduler: "WARN",
      backup: "WARN",
    });
    expect(statusOf(facts({ jobFailures: 2 })).scheduler).toBe("WARN");
    expect(statusOf(facts({ lastBackupAt: ago(36 * DAY) })).backup).toBe("WARN");
  });

  it("warns on a failed AI call only within the last day", () => {
    expect(statusOf(facts({ lastAiCall: { at: ago(MIN), ok: false } })).ai).toBe("WARN");
    expect(statusOf(facts({ lastAiCall: { at: ago(2 * DAY), ok: false } })).ai).toBe("OK");
  });

  it("counts items waiting for review", () => {
    const checks = healthChecks(facts({ pendingApprovals: 3, pendingMemories: 1 }));
    expect(checks.find((c) => c.key === "approvals")).toMatchObject({ status: "WARN", count: 3 });
    expect(checks.find((c) => c.key === "memories")).toMatchObject({ status: "WARN", count: 1 });
  });
});
