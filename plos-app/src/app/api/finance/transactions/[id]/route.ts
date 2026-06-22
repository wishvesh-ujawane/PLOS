import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { financeTransactionUpdateSchema } from "@/lib/validations/finance";

type Params = { params: Promise<{ id: string }> };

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

function normaliseTags(tags: string[] | undefined): string[] {
  if (!tags || tags.length === 0) return [];
  const seen = new Set<string>();
  for (const t of tags) {
    const n = t.trim().toLowerCase();
    if (n) seen.add(n);
  }
  return Array.from(seen);
}

async function loadOwned(userId: string, id: string) {
  const t = await prisma.financeTransaction.findFirst({ where: { id, userId } });
  if (!t) throw new HttpError(404, "Transaction not found");
  return t;
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await loadOwned(userId, id);
    const t = await prisma.financeTransaction.findUnique({
      where: { id },
      include: txInclude,
    });
    return NextResponse.json(t ? serialize(t) : null);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    const existing = await loadOwned(userId, id);
    const body = await req.json();
    const data = financeTransactionUpdateSchema.parse(body);

    // Effective kind / accountId / transferToAccountId after applying the patch
    // — needed for the currency-match + transfer-target ownership checks.
    const effectiveKind = data.kind ?? existing.kind;
    const effectiveAccountId = data.accountId ?? existing.accountId;
    const effectiveTransferToAccountId =
      data.transferToAccountId !== undefined
        ? data.transferToAccountId
        : existing.transferToAccountId;

    // Verify ownership of any account / category referenced (existing OR new).
    const [srcAccount, dstAccount, category] = await Promise.all([
      prisma.financeAccount.findFirst({
        where: { id: effectiveAccountId, userId },
        select: { id: true, currency: true },
      }),
      effectiveTransferToAccountId
        ? prisma.financeAccount.findFirst({
            where: { id: effectiveTransferToAccountId, userId },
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
    if (effectiveTransferToAccountId && !dstAccount) {
      throw new HttpError(400, "Invalid transferToAccountId");
    }
    if (data.categoryId && !category) throw new HttpError(400, "Invalid category");

    // Audit N5 fix: category.kind must agree with the effective transaction
    // kind (NOT just data.kind — PATCH may change one without the other).
    // TRANSFER rows can't carry a category (zod superRefine enforces null),
    // so they skip this gate.
    if (category && effectiveKind !== "TRANSFER" && category.kind !== effectiveKind) {
      throw new HttpError(
        400,
        `Category kind (${category.kind}) does not match transaction kind (${effectiveKind})`,
      );
    }

    // Currency rule: existing currency must match source account's currency
    // (since we denormalise on write). If accountId changed but currency
    // didn't, re-anchor currency to the new source.
    const explicitCurrency = data.currency;
    let nextCurrency = explicitCurrency ?? existing.currency;
    if (data.accountId && !explicitCurrency) nextCurrency = srcAccount.currency;
    if (explicitCurrency && explicitCurrency !== srcAccount.currency) {
      throw new HttpError(400, "Transaction currency must match the source account");
    }

    // Transfer cross-currency check (re-run whenever account or destination shifted).
    if (
      effectiveKind === "TRANSFER" &&
      dstAccount &&
      dstAccount.currency !== srcAccount.currency
    ) {
      throw new HttpError(400, "Cross-currency transfers are not supported");
    }

    // Effective kind invariants — these are also enforced in the zod
    // superRefine, but we apply them again on the merged state.
    if (effectiveKind === "TRANSFER" && !effectiveTransferToAccountId) {
      throw new HttpError(400, "Transfers require a destination account");
    }
    if (effectiveKind !== "TRANSFER" && effectiveTransferToAccountId) {
      throw new HttpError(400, "Only TRANSFER rows may set transferToAccountId");
    }

    const updateData: Prisma.FinanceTransactionUpdateInput = {};
    if (data.accountId !== undefined) {
      updateData.account = { connect: { id: data.accountId } };
    }
    if (data.categoryId !== undefined) {
      updateData.category =
        data.categoryId === null ? { disconnect: true } : { connect: { id: data.categoryId } };
    }
    if (effectiveKind === "TRANSFER") {
      // TRANSFER never carries a category — force-null if it was something else before.
      updateData.category = { disconnect: true };
    }
    if (data.kind !== undefined) updateData.kind = data.kind;
    if (data.amount !== undefined) updateData.amount = data.amount;
    if (explicitCurrency !== undefined || data.accountId !== undefined) {
      updateData.currency = nextCurrency;
    }
    if (data.occurredAt !== undefined) {
      updateData.occurredAt =
        data.occurredAt instanceof Date ? data.occurredAt : new Date(data.occurredAt);
    }
    if (data.note !== undefined) updateData.note = data.note ? data.note : null;
    if (data.tags !== undefined) updateData.tags = normaliseTags(data.tags);
    if (data.transferToAccountId !== undefined) {
      updateData.transferToAccount =
        data.transferToAccountId === null
          ? { disconnect: true }
          : { connect: { id: data.transferToAccountId } };
    }
    if (effectiveKind !== "TRANSFER") {
      updateData.transferToAccount = { disconnect: true };
    }

    const updated = await prisma.financeTransaction.update({
      where: { id },
      data: updateData,
      include: txInclude,
    });
    return NextResponse.json(serialize(updated));
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await loadOwned(userId, id);
    await prisma.financeTransaction.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
