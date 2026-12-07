import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { backlogCreateSchema } from "@/lib/validations/backlog";
import type { Prisma, BacklogStatus, BacklogSource, Priority } from "@/generated/prisma/client";

const VALID_STATUS = new Set(["NEW", "PICKED", "IN_PROGRESS", "SHIPPED", "REJECTED"]);

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const area = searchParams.get("area");
    const source = searchParams.get("source");
    const q = searchParams.get("q");

    const where: Prisma.BacklogItemWhereInput = { userId };
    if (status && VALID_STATUS.has(status)) where.status = status as BacklogStatus;
    if (area) where.area = area;
    if (source === "CHAT" || source === "MANUAL") where.source = source as BacklogSource;
    if (q) {
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
      ];
    }

    const items = await prisma.backlogItem.findMany({
      where,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 500,
    });
    return NextResponse.json(items);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = backlogCreateSchema.parse(body);
    const item = await prisma.backlogItem.create({
      data: {
        userId,
        title: data.title,
        description: data.description || null,
        area: data.area,
        priority: data.priority as Priority,
        source: data.source as BacklogSource,
        sourceText: data.sourceText || null,
      },
    });
    return NextResponse.json(item, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
