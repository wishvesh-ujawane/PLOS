import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { financeAccountUpdateSchema } from "@/lib/validations/finance";

type Params = { params: Promise<{ id: string }> };

type RawAccount = {
  id: string;
  userId: string;
  name: string;
  kind: string;
  currency: string;
  openingBalance: Prisma.Decimal;
  archived: boolean;
  createdAt: Date;
  updatedAt: Date;
};

function serialize(a: RawAccount, balance: Prisma.Decimal) {
  return {
    id: a.id,
    name: a.name,
    kind: a.kind,
    currency: a.currency,
    openingBalance: a.openingBalance.toFixed(2),
    balance: balance.toFixed(2),
    archived: a.archived,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  };
}

async function loadOwned(userId: string, id: string): Promise<RawAccount> {
  const a = (await prisma.financeAccount.findFirst({
    where: { id, userId },
  })) as RawAccount | null;
  if (!a) throw new HttpError(404, "Account not found");
  return a;
}

/** Same shape as the list-route compute, but for a single account. */
async function computeBalance(userId: string, account: RawAccount): Promise<Prisma.Decimal> {
  const [byKind, transfersIn] = await Promise.all([
    prisma.financeTransaction.groupBy({
      by: ["kind"],
      where: { userId, accountId: account.id },
      _sum: { amount: true },
    }),
    prisma.financeTransaction.aggregate({
      where: { userId, kind: "TRANSFER", transferToAccountId: account.id },
      _sum: { amount: true },
    }),
  ]);
  let balance = new Prisma.Decimal(account.openingBalance);
  for (const row of byKind) {
    const amt = row._sum.amount ?? new Prisma.Decimal(0);
    if (row.kind === "INCOME") balance = balance.add(amt);
    else if (row.kind === "EXPENSE" || row.kind === "TRANSFER") balance = balance.sub(amt);
  }
  const inAmt = transfersIn._sum.amount ?? new Prisma.Decimal(0);
  balance = balance.add(inAmt);
  return balance;
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    const account = await loadOwned(userId, id);
    const balance = await computeBalance(userId, account);
    return NextResponse.json(serialize(account, balance));
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await loadOwned(userId, id);
    const body = await req.json();
    const data = financeAccountUpdateSchema.parse(body);

    const updateData: Prisma.FinanceAccountUpdateInput = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.kind !== undefined) updateData.kind = data.kind;
    if (data.currency !== undefined) updateData.currency = data.currency;
    if (data.openingBalance !== undefined) updateData.openingBalance = data.openingBalance;
    if (data.archived !== undefined) updateData.archived = data.archived;

    const updated = (await prisma.financeAccount.update({
      where: { id },
      data: updateData,
    })) as RawAccount;
    const balance = await computeBalance(userId, updated);
    return NextResponse.json(serialize(updated, balance));
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * DELETE: hard-delete only if there are zero transactions referencing this
 * account (as source `accountId` OR as transfer destination). Otherwise
 * soft-archive (set `archived: true`) and return 409. Rationale: schema uses
 * `onDelete: Restrict` on `FinanceTransaction.account`, so a hard delete with
 * transactions in place would crash at the DB layer.
 */
export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await loadOwned(userId, id);

    const txCount = await prisma.financeTransaction.count({
      where: {
        userId,
        OR: [{ accountId: id }, { transferToAccountId: id }],
      },
    });

    if (txCount === 0) {
      await prisma.financeAccount.delete({ where: { id } });
      return NextResponse.json({ ok: true, deleted: true });
    }

    await prisma.financeAccount.update({ where: { id }, data: { archived: true } });
    return NextResponse.json(
      { error: "Account has transactions — archived instead", archived: true },
      { status: 409 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
