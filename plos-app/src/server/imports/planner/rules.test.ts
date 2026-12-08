import { describe, expect, it } from "vitest";
import {
  isLiquidAssetGroup,
  isLiquidCategory,
  plannerContentHash,
  snapshotTotals,
  uniqueHoldings,
} from "./rules";
import type { PlannerBackup } from "./schema";

/** IMPLEMENTATION-PLAN 9.6: the planner's liquidity and totals rules (DATABASE §7.6). */
const base: PlannerBackup = {
  sampleData: false,
  profile: { age: 30, monthlyIncome: 0, monthlyExpenses: 0 },
  holdings: [],
  assets: [],
  liabilities: [],
  inflows: [],
  outflows: [],
  goals: [],
  assumptions: [],
};

describe("liquidity (planner plan-metrics rules)", () => {
  it("treats SGB, jewellery, government schemes, ULIPs and real estate holdings as illiquid", () => {
    for (const c of [
      "Gold · SGB",
      "Gold · Jewellery",
      "Government investments",
      "Miscellaneous · ULIP/insurance",
      "Real estate",
    ]) {
      expect(isLiquidCategory(c), c).toBe(false);
    }
    for (const c of [
      "Mutual funds · Index",
      "Cash & deposits · Cash",
      "Gold · Gold ETF",
      "Crypto",
      "Debt funds",
    ]) {
      expect(isLiquidCategory(c), c).toBe(true);
    }
  });

  it("treats homes, vehicles and retirement accounts as illiquid assets", () => {
    expect(isLiquidAssetGroup("Home & property")).toBe(false);
    expect(isLiquidAssetGroup("Vehicle", "Two-wheeler")).toBe(false);
    expect(isLiquidAssetGroup("EPF/PPF/VPF")).toBe(false);
    expect(isLiquidAssetGroup("Savings account", "Emergency fund")).toBe(true);
  });
});

describe("totals", () => {
  it("counts a holding listed as an asset once, like the planner", () => {
    const plan: PlannerBackup = {
      ...base,
      holdings: [
        { id: "h1", name: " Flat ", category: "Real estate", value: 10, invested: 10, sip: 0 },
        {
          id: "h2",
          name: "Fund",
          category: "Mutual funds · Index",
          value: 200.25,
          invested: 100,
          sip: 0,
        },
      ],
      assets: [{ id: "a1", name: "flat", amount: 1000, group: "Home & property" }],
      liabilities: [{ id: "l1", name: "Loan", amount: 300, group: "Loan" }],
    };
    expect(uniqueHoldings(plan).map((h) => h.id)).toEqual(["h2"]);
    expect(snapshotTotals(plan)).toEqual({
      totalAssets: "1200.25",
      totalLiabilities: "300.00",
      liquidAssets: "200.25",
    });
  });

  it("hashes content regardless of key order", () => {
    const reordered = JSON.parse(JSON.stringify({ assumptions: [], ...base })) as PlannerBackup;
    expect(plannerContentHash(reordered)).toBe(plannerContentHash(base));
    expect(plannerContentHash({ ...base, profile: { ...base.profile, age: 31 } })).not.toBe(
      plannerContentHash(base),
    );
  });
});
