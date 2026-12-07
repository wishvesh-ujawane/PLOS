import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import {
  learningCreateSchema,
  LearningStatusEnum,
  LearningTypeEnum,
} from "@/lib/validations/learning";
import type { Prisma } from "@/generated/prisma/client";

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const type = searchParams.get("type");
    const includeArchived = searchParams.get("includeArchived") === "1";

    const where: Prisma.LearningItemWhereInput = { userId };
    if (!includeArchived) where.archivedAt = null;
    const s = status ? LearningStatusEnum.safeParse(status) : null;
    if (s?.success) where.status = s.data;
    const t = type ? LearningTypeEnum.safeParse(type) : null;
    if (t?.success) where.type = t.data;

    const items = await prisma.learningItem.findMany({
      where,
      orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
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
    const data = learningCreateSchema.parse(body);
    const item = await prisma.learningItem.create({
      data: {
        userId,
        title: data.title,
        type: data.type,
        status: data.status,
        provider: data.provider || null,
        url: data.url || null,
        notes: data.notes || null,
        progress: data.progress ?? 0,
        totalUnits: data.totalUnits ?? null,
        doneUnits: data.doneUnits ?? null,
        level: data.level || null,
        startedAt: data.status === "ACTIVE" ? new Date() : null,
      },
    });
    return NextResponse.json(item, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
