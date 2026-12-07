import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { budgetUpsertSchema } from "@/lib/validations/finance";
import {
  formatYmdUtc,
  istCurrentMonth,
  istMonthStart,
  istNextMonthStart,
  utcMonthStartDate,
} from "@/lib/utils";

type RawBudget = {
  id: string;
  userId: string;
  categoryId: string;
  monthStart: Date;
  amount: Prisma.Decimal;
  createdAt: Date;
  updatedAt: Date;
};

function serialize(b: RawBudget, extra: { spent: string; remaining: string; category?: unknown }) {
  return {
    id: b.id,
    categoryId: b.categoryId,
    monthStart: formatYmdUtc(b.monthStart),
    amount: b.amount.toFixed(2),
    spent: extra.spent,
    remaining: extra.remaining,
    category: extra.category ?? null,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
}

/** Accepts "YYYY-MM" / ISO datetime / Date and returns the canonical IST month string. */
function toMonthString(input: string | Date): string {
  if (input instanceof Date) {
    // Express the date in IST then take YYYY-MM.
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
    })
      .format(input)
      .slice(0, 7);
  }
  if (/^\d{4}-\d{2}$/.test(input)) return input;
  // ISO datetime — re-parse as Date.
  return toMonthString(new Date(input));
}

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const monthParam = searchParams.get("month");
    const month = monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : istCurrentMonth();

    const monthStart = utcMonthStartDate(month);
    const istStart = istMonthStart(month);
    const istEnd = istNextMonthStart(month);

    const budgets = (await prisma.budget.findMany({
      where: { userId, monthStart },
      include: {
        category: { select: { id: true, name: true, kind: true, color: true, icon: true } },
      },
    })) as Array<RawBudget & { category: unknown }>;

    if (budgets.length === 0) {
      return NextResponse.json({ month, items: [] });
    }

    // Sum spend per category for the requested month.
    const spend = await prisma.financeTransaction.groupBy({
      by: ["categoryId"],
      where: {
        userId,
        kind: "EXPENSE",
        categoryId: { in: budgets.map((b) => b.categoryId) },
        occurredAt: { gte: istStart, lt: istEnd },
      },
      _sum: { amount: true },
    });
    const spendByCat = new Map<string, Prisma.Decimal>();
    for (const row of spend) {
      if (row.categoryId) {
        spendByCat.set(row.categoryId, row._sum.amount ?? new Prisma.Decimal(0));
      }
    }

    const items = budgets.map((b) => {
      const spent = spendByCat.get(b.categoryId) ?? new Prisma.Decimal(0);
      const remaining = new Prisma.Decimal(b.amount).sub(spent);
      return serialize(b, {
        spent: spent.toFixed(2),
        remaining: remaining.toFixed(2),
        category: b.category,
      });
    });
    return NextResponse.json({ month, items });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = budgetUpsertSchema.parse(body);

    // Verify category ownership AND that it is an EXPENSE category.
    const category = await prisma.financeCategory.findFirst({
      where: { id: data.categoryId, userId },
      select: { id: true, kind: true, name: true, color: true, icon: true },
    });
    if (!category) throw new HttpError(400, "Invalid category");
    if (category.kind !== "EXPENSE") {
      throw new HttpError(400, "Budgets are only supported for EXPENSE categories");
    }

    const month = toMonthString(data.monthStart);
    const monthStart = utcMonthStartDate(month);

    const upserted = (await prisma.budget.upsert({
      where: {
        userId_categoryId_monthStart: {
          userId,
          categoryId: data.categoryId,
          monthStart,
        },
      },
      create: {
        userId,
        categoryId: data.categoryId,
        monthStart,
        amount: data.amount,
      },
      update: {
        amount: data.amount,
      },
    })) as RawBudget;

    // Compute fresh spent / remaining for the response.
    const istStart = istMonthStart(month);
    const istEnd = istNextMonthStart(month);
    const sum = await prisma.financeTransaction.aggregate({
      where: {
        userId,
        kind: "EXPENSE",
        categoryId: data.categoryId,
        occurredAt: { gte: istStart, lt: istEnd },
      },
      _sum: { amount: true },
    });
    const spent = sum._sum.amount ?? new Prisma.Decimal(0);
    const remaining = new Prisma.Decimal(upserted.amount).sub(spent);

    return NextResponse.json(
      serialize(upserted, {
        spent: spent.toFixed(2),
        remaining: remaining.toFixed(2),
        category,
      }),
      { status: 201 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
