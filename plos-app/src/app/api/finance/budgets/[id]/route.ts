import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { budgetUpdateSchema } from "@/lib/validations/finance";
import { formatYmdUtc } from "@/lib/utils";

type Params = { params: Promise<{ id: string }> };

type RawBudget = {
  id: string;
  userId: string;
  categoryId: string;
  monthStart: Date;
  amount: Prisma.Decimal;
  createdAt: Date;
  updatedAt: Date;
};

function serialize(b: RawBudget) {
  return {
    id: b.id,
    categoryId: b.categoryId,
    monthStart: formatYmdUtc(b.monthStart),
    amount: b.amount.toFixed(2),
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
}

async function loadOwned(userId: string, id: string): Promise<RawBudget> {
  const b = (await prisma.budget.findFirst({ where: { id, userId } })) as RawBudget | null;
  if (!b) throw new HttpError(404, "Budget not found");
  return b;
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await loadOwned(userId, id);
    const body = await req.json();
    const data = budgetUpdateSchema.parse(body);

    const updated = (await prisma.budget.update({
      where: { id },
      data: { amount: data.amount },
    })) as RawBudget;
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
    await prisma.budget.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
