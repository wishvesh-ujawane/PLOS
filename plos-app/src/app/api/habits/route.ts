import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { habitCreateSchema } from "@/lib/validations/habit";

function parseDate(s: string): Date {
  // yyyy-mm-dd → UTC midnight
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const includeArchived = searchParams.get("includeArchived") === "1";
    const days = Math.min(60, Math.max(1, Number(searchParams.get("days") ?? "7")));

    const habits = await prisma.habit.findMany({
      where: {
        userId,
        ...(includeArchived ? {} : { archivedAt: null }),
      },
      orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    });

    // Fetch the last N days of logs in one go
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const start = new Date(today);
    start.setUTCDate(start.getUTCDate() - (days - 1));

    const logs = await prisma.habitLog.findMany({
      where: {
        userId,
        date: { gte: start, lte: today },
      },
      select: { habitId: true, date: true, completed: true },
    });

    const byHabit = new Map<string, Map<string, boolean>>();
    for (const h of habits) byHabit.set(h.id, new Map());
    for (const l of logs) {
      const day = isoDay(l.date);
      byHabit.get(l.habitId)?.set(day, l.completed);
    }

    // Build day list and per-habit history + streak
    const dayList: string[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setUTCDate(d.getUTCDate() - i);
      dayList.push(isoDay(d));
    }

    const enriched = habits.map((h) => {
      const map = byHabit.get(h.id) ?? new Map<string, boolean>();
      const history = dayList.map((day) => ({ date: day, completed: !!map.get(day) }));

      // streak: count back from today while completed
      let streak = 0;
      for (let i = history.length - 1; i >= 0; i--) {
        if (history[i].completed) streak++;
        else break;
      }

      return {
        ...h,
        history,
        streak,
        completedToday: !!map.get(isoDay(today)),
      };
    });

    return NextResponse.json({ days: dayList, habits: enriched });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = habitCreateSchema.parse(body);

    const habit = await prisma.habit.create({
      data: {
        userId,
        title: data.title,
        description: data.description || null,
        workModes: data.workModes ?? [],
        isRitual: data.isRitual ?? false,
        ritualType: data.ritualType ?? null,
        color: data.color || null,
        order: data.order ?? 0,
      },
    });
    return NextResponse.json(habit, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

// helper exported for the log route
export { parseDate, isoDay };
