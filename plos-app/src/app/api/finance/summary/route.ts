import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { financeSummaryQuerySchema } from "@/lib/validations/finance";
import { istCurrentMonth, istMonthStart, istNextMonthStart } from "@/lib/utils";

/**
 * GET /api/finance/summary?month=YYYY-MM
 *
 * Per-currency rollup. Transfers are EXCLUDED from category totals and from
 * totalIncome / totalExpense (they don't change net worth); they DO affect
 * `byAccount.balance` so the account rings stay accurate.
 */

type CategoryGroup = {
  currency: string;
  kind: "INCOME" | "EXPENSE" | "TRANSFER";
  categoryId: string | null;
  _sum: { amount: Prisma.Decimal | null };
};

type CurrencyBucket = {
  currency: string;
  totalIncome: Prisma.Decimal;
  totalExpense: Prisma.Decimal;
  byCategory: Map<string, Prisma.Decimal>;
  byAccount: Map<string, Prisma.Decimal>;
};

function bucketFor(map: Map<string, CurrencyBucket>, currency: string): CurrencyBucket {
  let b = map.get(currency);
  if (!b) {
    b = {
      currency,
      totalIncome: new Prisma.Decimal(0),
      totalExpense: new Prisma.Decimal(0),
      byCategory: new Map(),
      byAccount: new Map(),
    };
    map.set(currency, b);
  }
  return b;
}

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const monthParam = searchParams.get("month") ?? istCurrentMonth();
    const { month } = financeSummaryQuerySchema.parse({ month: monthParam });

    const gte = istMonthStart(month);
    const lt = istNextMonthStart(month);

    // 1. Category rollup — currency × kind × category.
    const catGroups = (await prisma.financeTransaction.groupBy({
      by: ["currency", "kind", "categoryId"],
      where: { userId, occurredAt: { gte, lt } },
      _sum: { amount: true },
    })) as unknown as CategoryGroup[];

    // 2. Account rollup — currency × accountId × kind (for balance math).
    //    Plus a separate pass for transfers-in (per dest account).
    const [byAccountKind, transfersIn, accounts] = await Promise.all([
      prisma.financeTransaction.groupBy({
        by: ["accountId", "kind", "currency"],
        where: { userId },
        _sum: { amount: true },
      }),
      prisma.financeTransaction.groupBy({
        by: ["transferToAccountId", "currency"],
        where: {
          userId,
          kind: "TRANSFER",
          transferToAccountId: { not: null },
        },
        _sum: { amount: true },
      }),
      prisma.financeAccount.findMany({
        where: { userId },
        select: {
          id: true,
          name: true,
          kind: true,
          currency: true,
          openingBalance: true,
          archived: true,
        },
      }),
    ]);

    // 3. Category names (single round-trip).
    const catIds = Array.from(
      new Set(catGroups.map((g) => g.categoryId).filter((x): x is string => !!x)),
    );
    const categoriesById = new Map<
      string,
      { id: string; name: string; kind: "INCOME" | "EXPENSE"; color: string; icon: string }
    >();
    if (catIds.length > 0) {
      const cats = await prisma.financeCategory.findMany({
        where: { id: { in: catIds }, userId },
        select: { id: true, name: true, kind: true, color: true, icon: true },
      });
      for (const c of cats) categoriesById.set(c.id, c);
    }

    // ─── Aggregate per-currency totals ───────────────────────────────────────
    const byCurrency = new Map<string, CurrencyBucket>();

    for (const g of catGroups) {
      const b = bucketFor(byCurrency, g.currency);
      const amt = g._sum.amount ?? new Prisma.Decimal(0);

      // Transfers are excluded from category totals and income/expense totals.
      if (g.kind === "TRANSFER") continue;

      if (g.kind === "INCOME") b.totalIncome = b.totalIncome.add(amt);
      else if (g.kind === "EXPENSE") b.totalExpense = b.totalExpense.add(amt);

      // Audit N1 fix: key uncategorised buckets per kind so an uncategorised
      // INCOME row doesn't blend into the EXPENSE chart (and vice versa).
      // Real categories already carry a single intrinsic kind, so they can
      // continue to key on id alone.
      const catKey = g.categoryId ?? `__uncategorised__::${g.kind}`;
      const prev = b.byCategory.get(catKey) ?? new Prisma.Decimal(0);
      b.byCategory.set(catKey, prev.add(amt));
    }

    // ─── Per-account balances (all-time, like the accounts route) ────────────
    for (const a of accounts) {
      const b = bucketFor(byCurrency, a.currency);
      b.byAccount.set(a.id, new Prisma.Decimal(a.openingBalance));
    }
    for (const row of byAccountKind) {
      const acct = accounts.find((a) => a.id === row.accountId);
      if (!acct) continue;
      const b = bucketFor(byCurrency, acct.currency);
      const cur = b.byAccount.get(row.accountId);
      if (!cur) continue;
      const amt = row._sum.amount ?? new Prisma.Decimal(0);
      if (row.kind === "INCOME") b.byAccount.set(row.accountId, cur.add(amt));
      else if (row.kind === "EXPENSE" || row.kind === "TRANSFER") {
        b.byAccount.set(row.accountId, cur.sub(amt));
      }
    }
    for (const row of transfersIn) {
      if (!row.transferToAccountId) continue;
      const acct = accounts.find((a) => a.id === row.transferToAccountId);
      if (!acct) continue;
      const b = bucketFor(byCurrency, acct.currency);
      const cur = b.byAccount.get(row.transferToAccountId);
      if (!cur) continue;
      const amt = row._sum.amount ?? new Prisma.Decimal(0);
      b.byAccount.set(row.transferToAccountId, cur.add(amt));
    }

    // ─── Shape output ────────────────────────────────────────────────────────
    const accountById = new Map(accounts.map((a) => [a.id, a]));
    const currencies = Array.from(byCurrency.values())
      .sort((a, b) => a.currency.localeCompare(b.currency))
      .map((b) => {
        const net = b.totalIncome.sub(b.totalExpense);
        const byCategory = Array.from(b.byCategory.entries())
          .map(([catKey, amount]) => {
            if (catKey.startsWith("__uncategorised__::")) {
              const kind = catKey.slice("__uncategorised__::".length) as "INCOME" | "EXPENSE";
              return {
                categoryId: null,
                name: "Uncategorised",
                color: "#94a3b8",
                icon: "circle",
                kind,
                amount: amount.toFixed(2),
              };
            }
            const meta = categoriesById.get(catKey);
            return {
              categoryId: catKey,
              name: meta?.name ?? "Unknown",
              color: meta?.color ?? "#64748b",
              icon: meta?.icon ?? "circle",
              kind: meta?.kind ?? null,
              amount: amount.toFixed(2),
            };
          })
          .sort((a, b) => Number(b.amount) - Number(a.amount));
        const byAccount = Array.from(b.byAccount.entries())
          .map(([accountId, balance]) => {
            const a = accountById.get(accountId);
            return {
              accountId,
              name: a?.name ?? "Unknown",
              kind: a?.kind ?? null,
              balance: balance.toFixed(2),
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name));
        return {
          currency: b.currency,
          totalIncome: b.totalIncome.toFixed(2),
          totalExpense: b.totalExpense.toFixed(2),
          net: net.toFixed(2),
          byCategory,
          byAccount,
        };
      });

    return NextResponse.json({ month, currencies });
  } catch (err) {
    return toErrorResponse(err);
  }
}
