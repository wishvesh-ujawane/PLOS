import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { financeAccountCreateSchema } from "@/lib/validations/finance";

// Per ADL #38: Decimal fields ride the wire as strings (`.toFixed(2)`).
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

/**
 * For the given user, return a `Map<accountId, balance>` computed as
 * `openingBalance + Σ incoming − Σ outgoing`, where:
 *   incoming  = INCOME rows on the account OR TRANSFER rows landing in it
 *   outgoing  = EXPENSE rows on the account OR TRANSFER rows leaving it
 *
 * Issued as 2 group-bys (per the ADL #38 perf budget) then joined in JS.
 */
async function computeBalances(userId: string, accounts: RawAccount[]) {
  const [byAccount, transfersIn] = await Promise.all([
    prisma.financeTransaction.groupBy({
      by: ["accountId", "kind"],
      where: { userId },
      _sum: { amount: true },
    }),
    prisma.financeTransaction.groupBy({
      by: ["transferToAccountId"],
      where: { userId, kind: "TRANSFER", transferToAccountId: { not: null } },
      _sum: { amount: true },
    }),
  ]);

  const balances = new Map<string, Prisma.Decimal>();
  for (const a of accounts) balances.set(a.id, new Prisma.Decimal(a.openingBalance));

  for (const row of byAccount) {
    const cur = balances.get(row.accountId);
    if (!cur) continue;
    const amt = row._sum.amount ?? new Prisma.Decimal(0);
    if (row.kind === "INCOME") balances.set(row.accountId, cur.add(amt));
    else if (row.kind === "EXPENSE" || row.kind === "TRANSFER") {
      balances.set(row.accountId, cur.sub(amt));
    }
  }
  for (const row of transfersIn) {
    if (!row.transferToAccountId) continue;
    const cur = balances.get(row.transferToAccountId);
    if (!cur) continue;
    const amt = row._sum.amount ?? new Prisma.Decimal(0);
    balances.set(row.transferToAccountId, cur.add(amt));
  }
  return balances;
}

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const includeArchived = searchParams.get("includeArchived") === "1";

    const where: Prisma.FinanceAccountWhereInput = { userId };
    if (!includeArchived) where.archived = false;

    const accounts = (await prisma.financeAccount.findMany({
      where,
      orderBy: [{ archived: "asc" }, { createdAt: "asc" }],
    })) as RawAccount[];

    const balances = await computeBalances(userId, accounts);
    return NextResponse.json(
      accounts.map((a) => serialize(a, balances.get(a.id) ?? new Prisma.Decimal(0))),
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = financeAccountCreateSchema.parse(body);

    const created = (await prisma.financeAccount.create({
      data: {
        userId,
        name: data.name,
        kind: data.kind,
        currency: data.currency,
        openingBalance: data.openingBalance,
        archived: data.archived,
      },
    })) as RawAccount;

    // Brand-new account: no transactions → balance == openingBalance.
    return NextResponse.json(serialize(created, new Prisma.Decimal(created.openingBalance)), {
      status: 201,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
