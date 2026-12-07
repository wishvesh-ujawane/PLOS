import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { financeCategoryUpdateSchema } from "@/lib/validations/finance";

type Params = { params: Promise<{ id: string }> };

async function loadOwned(userId: string, id: string) {
  const c = await prisma.financeCategory.findFirst({ where: { id, userId } });
  if (!c) throw new HttpError(404, "Category not found");
  return c;
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    const category = await loadOwned(userId, id);
    return NextResponse.json(category);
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
    const data = financeCategoryUpdateSchema.parse(body);

    const updateData: Prisma.FinanceCategoryUpdateInput = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.kind !== undefined) updateData.kind = data.kind;
    if (data.color !== undefined) updateData.color = data.color;
    if (data.icon !== undefined) updateData.icon = data.icon;
    if (data.archived !== undefined) updateData.archived = data.archived;

    try {
      const updated = await prisma.financeCategory.update({
        where: { id },
        data: updateData,
      });
      return NextResponse.json(updated);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        return NextResponse.json(
          { error: "A category with this name and kind already exists" },
          { status: 409 },
        );
      }
      throw e;
    }
  } catch (err) {
    return toErrorResponse(err);
  }
}

/**
 * DELETE: hard-delete only when zero transactions reference this category;
 * otherwise soft-archive and return 409. The schema sets `onDelete: SetNull`
 * on `FinanceTransaction.categoryId`, so hard delete WOULD succeed — but
 * archiving preserves history and is the safer default UX-wise.
 */
export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await loadOwned(userId, id);

    const txCount = await prisma.financeTransaction.count({
      where: { userId, categoryId: id },
    });

    if (txCount === 0) {
      await prisma.financeCategory.delete({ where: { id } });
      return NextResponse.json({ ok: true, deleted: true });
    }

    await prisma.financeCategory.update({ where: { id }, data: { archived: true } });
    return NextResponse.json(
      { error: "Category has transactions — archived instead", archived: true },
      { status: 409 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
