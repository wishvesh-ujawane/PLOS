import "server-only";
import { createHash } from "node:crypto";
import { fromPaise, toPaise } from "@/lib/money";
import type { PlannerBackup, PlannerHoldingInput } from "./schema";

/**
 * Pure planner rules (DATABASE §7.6, PRD FR-FIN-06..07). Totals and liquidity
 * follow the Master Planner's own `plan-metrics.ts`, so imported totals match
 * what the planner shows.
 */

/** Holdings the planner counts as liquid (its `isLiquidCategory`). */
export function isLiquidCategory(category: string): boolean {
  const v = category.toLowerCase();
  return !(
    v === "real estate" ||
    v.includes("government investments") ||
    v.includes("gold · sgb") ||
    v.includes("gold · jewellery") ||
    v.includes("ulip")
  );
}

const ILLIQUID_ASSET =
  /(home|house|property|real estate|jewell|sgb|sovereign gold bond|ulip|insurance|epf|ppf|vpf|vehicle|car|bike|two.wheeler|scooter|motorcycle)/;

/** Asset line items the planner counts as liquid (its `isLiquidAssetGroup`). */
export function isLiquidAssetGroup(group: string, name = ""): boolean {
  return !ILLIQUID_ASSET.test(`${group} ${name}`.toLowerCase());
}

/** Holdings not already listed as an asset with the same name (the planner's `uniqueHoldings`). */
export function uniqueHoldings(plan: PlannerBackup): PlannerHoldingInput[] {
  const assetNames = new Set(plan.assets.map((a) => a.name.trim().toLowerCase()));
  return plan.holdings.filter((h) => !assetNames.has(h.name.trim().toLowerCase()));
}

const paise = (n: number) => toPaise(n);

export interface SnapshotTotals {
  totalAssets: string;
  totalLiabilities: string;
  liquidAssets: string;
}

export function snapshotTotals(plan: PlannerBackup): SnapshotTotals {
  const holdings = uniqueHoldings(plan);
  const sum = (values: number[]) => values.reduce((s, v) => s + paise(v), 0);
  return {
    totalAssets: fromPaise(
      sum([...plan.assets.map((a) => a.amount), ...holdings.map((h) => h.value)]),
    ),
    totalLiabilities: fromPaise(sum(plan.liabilities.map((l) => l.amount))),
    liquidAssets: fromPaise(
      sum([
        ...plan.assets.filter((a) => isLiquidAssetGroup(a.group, a.name)).map((a) => a.amount),
        ...holdings.filter((h) => isLiquidCategory(h.category)).map((h) => h.value),
      ]),
    ),
  };
}

function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, stable((value as Record<string, unknown>)[k])]),
    );
  }
  return value;
}

/** SHA-256 of the parsed backup with sorted keys, so field order doesn't matter. */
export function plannerContentHash(plan: PlannerBackup): string {
  return createHash("sha256")
    .update(JSON.stringify(stable(plan)))
    .digest("hex");
}

/** Number → money string with 2 decimals. */
export const money = (n: number): string => fromPaise(paise(n));
