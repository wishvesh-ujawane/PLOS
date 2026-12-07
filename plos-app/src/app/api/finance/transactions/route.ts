import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import {
  FinanceTransactionKindEnum,
  financeTransactionCreateSchema,
} from "@/lib/validations/finance";
import { istCurrentMonth, istMonthStart, istNextMonthStart } from "@/lib/utils";

// ─── Wire shape ──────────────────────────────────────────────────────────────

type IncludeShape = {
  account: { select: { id: true; name: true; kind: true; currency: true } };
  category: { select: { id: true; name: true; kind: true; color: true; icon: true } };
  transferToAccount: { select: { id: true; name: true; kind: true; currency: true } };
};

const txInclude: IncludeShape = {
  account: { select: { id: true, name: true, kind: true, currency: true } },
  category: { select: { id: true, name: true, kind: true, color: true, icon: true } },
  transferToAccount: { select: { id: true, name: true, kind: true, currency: true } },
};

type TxRow = Prisma.FinanceTransactionGetPayload<{ include: IncludeShape }>;

function serialize(t: TxRow) {
  return {
    id: t.id,
    accountId: t.accountId,
    categoryId: t.categoryId,
    kind: t.kind,
    amount: t.amount.toFixed(2),
    currency: t.currency,
    occurredAt: t.occurredAt,
    note: t.note,
    tags: t.tags,
    transferToAccountId: t.transferToAccountId,
    account: t.account,
    category: t.category,
    transferToAccount: t.transferToAccount,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function normaliseTags(tags: string[] | undefined): string[] {
  if (!tags || tags.length === 0) return [];
  const seen = new Set<string>();
  for (const t of tags) {
    const n = t.trim().toLowerCase();
    if (n) seen.add(n);
  }
  return Array.from(seen);
}

/** Returns the inclusive UTC range that bounds the requested filter. */
function resolveRange(searchParams: URLSearchParams): { gte: Date; lt: Date } {
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  if (from || to) {
    // Treat from/to as IST calendar dates (YYYY-MM-DD). `to` is inclusive.
    const fromIso = from ?? "1970-01-01";
    const toIso = to ?? "9999-12-31";
    const gte = new Date(`${fromIso}T00:00:00+05:30`);
    const lt = new Date(`${toIso}T00:00:00+05:30`);
    // Make `to` inclusive of the whole day.
    lt.setUTCDate(lt.getUTCDate() + 1);
    return { gte, lt };
  }
  const month = istCurrentMonth();
  return { gte: istMonthStart(month), lt: istNextMonthStart(month) };
}

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);

    const { gte, lt } = resolveRange(searchParams);
    const accountId = searchParams.get("accountId") ?? undefined;
    const categoryId = searchParams.get("categoryId") ?? undefined;
    const kindParam = searchParams.get("kind");
    const q = searchParams.get("q");
    const take = Math.min(Math.max(Number(searchParams.get("take") ?? 50), 1), 200);
    const skip = Math.max(Number(searchParams.get("skip") ?? 0), 0);

    const where: Prisma.FinanceTransactionWhereInput = {
      userId,
      occurredAt: { gte, lt },
    };
    if (accountId) where.accountId = accountId;
    if (categoryId) where.categoryId = categoryId;
    if (kindParam) {
      const parsed = FinanceTransactionKindEnum.safeParse(kindParam);
      if (parsed.success) where.kind = parsed.data;
    }
    if (q) where.note = { contains: q, mode: "insensitive" };

    const [rows, total] = await Promise.all([
      prisma.financeTransaction.findMany({
        where,
        include: txInclude,
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
        take,
        skip,
      }),
      prisma.financeTransaction.count({ where }),
    ]);

    const items = rows.map(serialize);
    const nextSkip = skip + rows.length < total ? skip + rows.length : null;
    return NextResponse.json({ items, total, nextSkip });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = financeTransactionCreateSchema.parse(body);

    // Verify ownership of accountId / transferToAccountId / categoryId.
    const [srcAccount, dstAccount, category] = await Promise.all([
      prisma.financeAccount.findFirst({
        where: { id: data.accountId, userId },
        select: { id: true, currency: true },
      }),
      data.transferToAccountId
        ? prisma.financeAccount.findFirst({
            where: { id: data.transferToAccountId, userId },
            select: { id: true, currency: true },
          })
        : Promise.resolve(null),
      data.categoryId
        ? prisma.financeCategory.findFirst({
            where: { id: data.categoryId, userId },
            select: { id: true, kind: true },
          })
        : Promise.resolve(null),
    ]);

    if (!srcAccount) throw new HttpError(400, "Invalid account");
    if (data.transferToAccountId && !dstAccount) {
      throw new HttpError(400, "Invalid transferToAccountId");
    }
    if (data.categoryId && !category) throw new HttpError(400, "Invalid category");

    // Audit N5 fix: category.kind must agree with transaction kind for
    // INCOME / EXPENSE rows. TRANSFER rows can't carry a category at all
    // (enforced by zod superRefine), so they skip this gate.
    if (category && data.kind !== "TRANSFER" && category.kind !== data.kind) {
      throw new HttpError(
        400,
        `Category kind (${category.kind}) does not match transaction kind (${data.kind})`,
      );
    }

    // Currency: denormalise from source; reject explicit mismatch.
    const currency = data.currency ?? srcAccount.currency;
    if (data.currency && data.currency !== srcAccount.currency) {
      throw new HttpError(400, "Transaction currency must match the source account");
    }

    // Cross-currency transfers are rejected for this slice (ADL #38 §3).
    if (data.kind === "TRANSFER" && dstAccount && dstAccount.currency !== srcAccount.currency) {
      throw new HttpError(400, "Cross-currency transfers are not supported");
    }

    const occurredAt =
      data.occurredAt instanceof Date ? data.occurredAt : new Date(data.occurredAt);

    const created = await prisma.financeTransaction.create({
      data: {
        userId,
        accountId: data.accountId,
        categoryId: data.kind === "TRANSFER" ? null : (data.categoryId ?? null),
        kind: data.kind,
        amount: data.amount,
        currency,
        occurredAt,
        note: data.note ? data.note : null,
        tags: normaliseTags(data.tags),
        transferToAccountId: data.kind === "TRANSFER" ? (data.transferToAccountId ?? null) : null,
      },
      include: txInclude,
    });

    return NextResponse.json(serialize(created), { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
