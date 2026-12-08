import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { timeBlockCreateSchema } from "@/lib/validations/timeBlock";

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const date = searchParams.get("date");
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json({ error: "?date=YYYY-MM-DD required" }, { status: 400 });
    }
    const blocks = await prisma.timeBlock.findMany({
      where: { userId, date: new Date(date) },
      orderBy: { startMin: "asc" },
      include: {
        project: { select: { id: true, title: true, emoji: true, color: true } },
        task: { select: { id: true, title: true, completedAt: true } },
        habit: { select: { id: true, title: true } },
      },
    });
    return NextResponse.json(blocks);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = timeBlockCreateSchema.parse(body);

    const block = await prisma.timeBlock.create({
      data: {
        userId,
        date: new Date(data.date),
        startMin: data.startMin,
        endMin: data.endMin,
        title: data.title,
        kind: data.kind,
        color: data.color ?? null,
        notes: data.notes ?? null,
        flex: data.flex,
        locked: data.locked,
        completed: data.completed,
        source: data.source,
        projectId: data.projectId ?? null,
        taskId: data.taskId ?? null,
        habitId: data.habitId ?? null,
        templateSlotId: data.templateSlotId ?? null,
      },
    });
    return NextResponse.json(block, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
