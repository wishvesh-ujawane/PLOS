import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { addMonths, istDayRange, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";

/**
 * AI usage by feature for a month (API §7.2, ARCHITECTURE §14): calls,
 * tokens and the cost in USD as a string (read-only, no budgets). Portkey's
 * answers carry no cost, so it's usually not measured: `costMeasured` tells a
 * real zero from an unknown one.
 */
export interface UsageRow {
  feature: string;
  calls: number;
  tokensIn: number;
  tokensOut: number;
  /** Adds up only the calls whose cost was reported; "0" when none was. */
  costEstimate: string;
  /** False when no call in the period has a known cost. */
  costMeasured: boolean;
}

/** `YYYY-MM` of the current IST month. */
export const currentMonth = (now = new Date()) => todayIst(now).slice(0, 7);

function monthRange(month: string): { gte: Date; lt: Date } {
  const first = `${month}-01`;
  return { gte: istDayRange(first).start, lt: istDayRange(addMonths(first, 1)).start };
}

export async function usageByFeature(userId: string, month: string): Promise<UsageRow[]> {
  const groups = await prisma.aiUsage.groupBy({
    by: ["feature"],
    where: { userId, createdAt: monthRange(month) },
    _count: { _all: true, costEstimate: true },
    _sum: { tokensIn: true, tokensOut: true, costEstimate: true },
    orderBy: { feature: "asc" },
  });
  return groups.map((g) => ({
    feature: g.feature,
    calls: g._count._all,
    tokensIn: g._sum.tokensIn ?? 0,
    tokensOut: g._sum.tokensOut ?? 0,
    costEstimate: (g._sum.costEstimate ?? 0).toString(),
    costMeasured: g._count.costEstimate > 0,
  }));
}

export function totalUsage(rows: UsageRow[]): Omit<UsageRow, "feature"> {
  const cost = rows.reduce((sum, r) => sum.plus(r.costEstimate), new Prisma.Decimal(0));
  return {
    calls: rows.reduce((n, r) => n + r.calls, 0),
    tokensIn: rows.reduce((n, r) => n + r.tokensIn, 0),
    tokensOut: rows.reduce((n, r) => n + r.tokensOut, 0),
    costEstimate: cost.toFixed(4),
    costMeasured: rows.some((r) => r.costMeasured),
  };
}

/** The owner's latest AI call and whether it answered (System health, F10). */
export async function lastAiCall(userId: string): Promise<{ at: Date; ok: boolean } | null> {
  const row = await prisma.aiUsage.findFirst({
    // A failed Settings → AI model check doesn't change the model in use.
    where: { userId, feature: { not: "model_check" } },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, outcome: true },
  });
  return row ? { at: row.createdAt, ok: row.outcome === "OK" } : null;
}
