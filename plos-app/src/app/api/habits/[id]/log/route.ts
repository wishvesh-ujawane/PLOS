import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { habitLogToggleSchema } from "@/lib/validations/habit";

type Params = { params: Promise<{ id: string }> };

function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id: habitId } = await params;

    const habit = await prisma.habit.findUnique({
      where: { id: habitId },
      select: { userId: true },
    });
    if (!habit) throw new HttpError(404, "Habit not found");
    if (habit.userId !== userId) throw new HttpError(403, "Forbidden");

    const body = await req.json();
    const data = habitLogToggleSchema.parse(body);
    const date = parseDate(data.date);

    const existing = await prisma.habitLog.findUnique({
      where: { habitId_date: { habitId, date } },
    });

    const nextCompleted = data.completed ?? !existing?.completed;

    if (!existing && !nextCompleted) {
      // nothing to do — no record, requested off
      return NextResponse.json({ habitId, date: data.date, completed: false });
    }

    const log = await prisma.habitLog.upsert({
      where: { habitId_date: { habitId, date } },
      create: {
        habitId,
        userId,
        date,
        completed: nextCompleted,
        note: data.note ?? null,
      },
      update: {
        completed: nextCompleted,
        ...(data.note !== undefined ? { note: data.note } : {}),
      },
    });

    return NextResponse.json(log);
  } catch (err) {
    return toErrorResponse(err);
  }
}
