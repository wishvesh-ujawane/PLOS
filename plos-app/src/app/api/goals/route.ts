import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { goalCreateSchema, GoalCategoryEnum, GoalHorizonEnum } from "@/lib/validations/goal";
import type { Prisma } from "@/generated/prisma/client";

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category");
    const horizon = searchParams.get("horizon");
    const includeArchived = searchParams.get("includeArchived") === "1";

    const where: Prisma.GoalWhereInput = { userId };
    if (!includeArchived) where.archivedAt = null;

    const cat = category ? GoalCategoryEnum.safeParse(category) : null;
    if (cat?.success) where.category = cat.data;

    const hor = horizon ? GoalHorizonEnum.safeParse(horizon) : null;
    if (hor?.success) where.horizon = hor.data;

    const goals = await prisma.goal.findMany({
      where,
      orderBy: [
        { completedAt: { sort: "asc", nulls: "first" } },
        { targetDate: { sort: "asc", nulls: "last" } },
        { createdAt: "desc" },
      ],
    });
    return NextResponse.json(goals);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = goalCreateSchema.parse(body);

    const goal = await prisma.goal.create({
      data: {
        userId,
        title: data.title,
        description: data.description || null,
        category: data.category,
        horizon: data.horizon,
        targetDate: data.targetDate ? new Date(data.targetDate as string) : null,
        progress: data.progress ?? 0,
        unit: data.unit || null,
        targetValue: data.targetValue ?? null,
        currentValue: data.currentValue ?? null,
        milestones: data.milestones ?? [],
        color: data.color || null,
      },
    });
    return NextResponse.json(goal, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
