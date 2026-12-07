import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { FinanceCategoryKindEnum, financeCategoryCreateSchema } from "@/lib/validations/finance";

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const includeArchived = searchParams.get("includeArchived") === "1";
    const kindParam = searchParams.get("kind");

    const where: Prisma.FinanceCategoryWhereInput = { userId };
    if (!includeArchived) where.archived = false;
    if (kindParam) {
      const parsed = FinanceCategoryKindEnum.safeParse(kindParam);
      if (parsed.success) where.kind = parsed.data;
    }

    const categories = await prisma.financeCategory.findMany({
      where,
      orderBy: [{ archived: "asc" }, { kind: "asc" }, { name: "asc" }],
    });
    return NextResponse.json(categories);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = financeCategoryCreateSchema.parse(body);

    try {
      const created = await prisma.financeCategory.create({
        data: {
          userId,
          name: data.name,
          kind: data.kind,
          color: data.color,
          icon: data.icon,
          archived: data.archived,
        },
      });
      return NextResponse.json(created, { status: 201 });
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
