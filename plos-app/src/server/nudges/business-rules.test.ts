import { describe, expect, it } from "vitest";
import {
  checklistCompleteRule,
  finishedWeeks,
  inactiveBusinessRule,
  kpiBehindRule,
} from "./business-rules";

// Wednesday 16 Dec 2026, IST.
const ctx = {
  userId: "u1",
  now: new Date("2026-12-16T06:00:00Z"),
  today: "2026-12-16",
  minutesIst: 690,
  pillarId: "p-biz",
};

describe("business nudges (PRD §8.6, FR-BIZ-07)", () => {
  it("flags an active business with nothing done for 14 days, once a week", () => {
    const drafts = inactiveBusinessRule(
      [
        { id: "b1", name: "Acme", lastActiveOn: "2026-12-02" },
        { id: "b2", name: "Beta", lastActiveOn: "2026-12-03" },
      ],
      ctx,
    );
    expect(drafts.map((d) => d.entityId)).toEqual(["b1"]);
    expect(drafts[0]).toMatchObject({
      kind: "business_inactive",
      dedupeKey: "business_inactive:b1:2026-12-14",
      linkUrl: "/businesses/b1",
      pillarId: "p-biz",
    });
    expect(drafts[0]!.title).not.toContain("Acme");
  });

  it("flags a KPI under target in each of the last 3 finished weeks", () => {
    expect(finishedWeeks(ctx.today)).toEqual(["2026-11-23", "2026-11-30", "2026-12-07"]);
    const kpi = (values: Array<[string, number]>) => ({
      kpiId: "k1",
      kpiName: "Paying users",
      businessId: "b1",
      businessName: "Acme",
      target: 10,
      values: new Map(values),
    });
    const behind = kpi([
      ["2026-11-23", 4],
      ["2026-11-30", 6],
      ["2026-12-07", 9],
    ]);
    expect(kpiBehindRule([behind], ctx)).toHaveLength(1);
    // One week on target, or a missing week, isn't three in a row.
    const met = kpi([
      ["2026-11-23", 4],
      ["2026-11-30", 10],
      ["2026-12-07", 9],
    ]);
    const missing = kpi([
      ["2026-11-30", 4],
      ["2026-12-07", 4],
    ]);
    expect(kpiBehindRule([met, missing], ctx)).toEqual([]);
  });

  it("suggests the next stage once the current checklist is complete", () => {
    const rows = [
      { businessId: "b1", businessName: "Acme", stage: "BUILD" as const, total: 3, done: 3 },
      { businessId: "b2", businessName: "Beta", stage: "BUILD" as const, total: 3, done: 2 },
      { businessId: "b3", businessName: "Gamma", stage: "SCALE" as const, total: 3, done: 3 },
      { businessId: "b4", businessName: "Delta", stage: "IDEA" as const, total: 0, done: 0 },
    ];
    const drafts = checklistCompleteRule(rows, ctx);
    expect(drafts.map((d) => d.entityId)).toEqual(["b1"]);
    expect(drafts[0]!.body).toContain("Launch");
  });
});
