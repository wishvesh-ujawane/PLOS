import { describe, expect, it } from "vitest";
import {
  budgetLineRule,
  emergencyFundRule,
  goalFundingRule,
  monthLabel,
  noSalaryRule,
  savingsSpentRule,
  staleImportRule,
  staleSnapshotRule,
  unattributedSpikeRule,
} from "./finance-rules";
import type { DetectorContext } from "./rules";

/** IMPLEMENTATION-PLAN 9.10: finance detectors' rules (PRD §8.6, FR-FIN-11). */
const now = new Date("2026-12-15T06:00:00Z");
const ctx: DetectorContext = { userId: "u", now, today: "2026-12-15", minutesIst: 690 };
const base = { pillarId: "fin" };
const days = (n: number) => new Date(now.getTime() - n * 86_400_000);
const noAmounts = (text: string) => expect(text).not.toMatch(/₹|9,?000|12,?000/);

describe("budget lines", () => {
  const line = (actual: number, section: "INFLOW" | "OUTFLOW" = "OUTFLOW") => ({
    planLineKey: "o1",
    name: "Food",
    section,
    plannedPaise: 10_000_00,
    actualPaise: actual,
  });

  it("warns at 90% and alerts over plan, as separate nudges", () => {
    expect(budgetLineRule([line(8_999_00)], "2026-12", ctx, base)).toEqual([]);
    const warn = budgetLineRule([line(9_000_00)], "2026-12", ctx, base)[0]!;
    expect(warn).toMatchObject({
      severity: "WARN",
      dedupeKey: "budget_line:o1:2026-12:90",
      pillarId: "fin",
    });
    expect(warn.body).toBe('"Food" is at 90% of its plan for December 2026.');
    const over = budgetLineRule([line(12_000_00)], "2026-12", ctx, base)[0]!;
    expect(over).toMatchObject({ severity: "ALERT", dedupeKey: "budget_line:o1:2026-12:100" });
    noAmounts(over.title + over.body);
  });

  it("ignores income lines and lines without a plan", () => {
    expect(budgetLineRule([line(20_000_00, "INFLOW")], "2026-12", ctx, base)).toEqual([]);
    expect(budgetLineRule([{ ...line(5), plannedPaise: 0 }], "2026-12", ctx, base)).toEqual([]);
  });
});

describe("data quality (FR-FIN-11)", () => {
  it("flags a month with rows but no income", () => {
    expect(noSalaryRule({ month: "2026-11", rowCount: 0, incomeCount: 0 }, ctx, base)).toEqual([]);
    expect(noSalaryRule({ month: "2026-11", rowCount: 5, incomeCount: 1 }, ctx, base)).toEqual([]);
    expect(
      noSalaryRule({ month: "2026-11", rowCount: 5, incomeCount: 0 }, ctx, base)[0],
    ).toMatchObject({
      dedupeKey: "no_salary:2026-11",
      body: expect.stringContaining("November 2026"),
    });
  });

  it("flags unplanned spending at 1.5× a usual month", () => {
    const spike = (current: number, avg: number) =>
      unattributedSpikeRule(
        { month: "2026-12", currentPaise: current, previousAveragePaise: avg },
        ctx,
        base,
      );
    expect(spike(149, 100)).toEqual([]);
    expect(spike(500, 0)).toEqual([]);
    expect(spike(150, 100)[0]?.body).toContain("150%");
  });

  it("flags stale imports after 7 days and stale snapshots after 30, weekly", () => {
    expect(staleImportRule(null, "2026-12-14", ctx, base)).toEqual([]);
    expect(staleImportRule(days(7), "2026-12-14", ctx, base)).toEqual([]);
    expect(staleImportRule(days(8), "2026-12-14", ctx, base)[0]).toMatchObject({
      dedupeKey: "stale_import:2026-12-14",
      linkUrl: "/finance/import",
    });
    expect(staleSnapshotRule(days(30), "2026-12-14", ctx, base)).toEqual([]);
    expect(staleSnapshotRule(days(31), "2026-12-14", ctx, base)[0]?.linkUrl).toBe(
      "/settings/connections",
    );
  });
});

describe("money signals", () => {
  it("raises the savings-spent alert with the PRD wording (FR-FIN-01e)", () => {
    expect(savingsSpentRule(0, "2026-12", ctx, base)).toEqual([]);
    const n = savingsSpentRule(2, "2026-12", ctx, base)[0]!;
    expect(`${n.title}: ${n.body}`).toBe(
      "Savings spent or lost without a record: Review and log what it was for in Finance Clarity.",
    );
    expect(n.severity).toBe("ALERT");
  });

  it("flags linked goals that got less than their SIP last month", () => {
    const goal = {
      goalKey: "g1",
      name: "Home",
      neededPaise: 8_000_00,
      contributedPaise: 5_000_00,
      linked: true,
    };
    expect(goalFundingRule([goal], "2026-11", ctx, base)[0]).toMatchObject({
      dedupeKey: "goal_funding:g1:2026-11",
      body: '"Home" received 62% of its monthly plan in November 2026.',
    });
    expect(goalFundingRule([{ ...goal, linked: false }], "2026-11", ctx, base)).toEqual([]);
    expect(
      goalFundingRule([{ ...goal, contributedPaise: 8_000_00 }], "2026-11", ctx, base),
    ).toEqual([]);
  });

  it("flags an emergency fund below six months of expenses", () => {
    expect(emergencyFundRule(null, "2026-12-14", ctx, base)).toEqual([]);
    expect(
      emergencyFundRule({ currentPaise: 10, targetPaise: 0 }, "2026-12-14", ctx, base),
    ).toEqual([]);
    const n = emergencyFundRule(
      { currentPaise: 150, targetPaise: 240 },
      "2026-12-14",
      ctx,
      base,
    )[0]!;
    expect(n.body).toBe("It covers 62% of six months of expenses.");
  });

  it("names months in full", () => {
    expect(monthLabel("2027-01")).toBe("January 2027");
  });
});
