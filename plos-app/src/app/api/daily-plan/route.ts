import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { dailyPlanUpsertSchema } from "@/lib/validations/dailyPlan";

// Reads the session cookie via requireUserId() — inherently dynamic.
export const dynamic = "force-dynamic";

function parseDay(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const date = searchParams.get("date");
    if (!date) {
      return NextResponse.json({ error: "date is required (YYYY-MM-DD)" }, { status: 400 });
    }
    const plan = await prisma.dailyPlan.findUnique({
      where: { userId_date: { userId, date: parseDay(date) } },
    });
    return NextResponse.json(plan);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = dailyPlanUpsertSchema.parse(body);
    const date = parseDay(data.date);

    // workMode defaults to user's profile workMode on create
    let workMode = data.workMode;
    if (!workMode) {
      const u = await prisma.user.findUnique({ where: { id: userId }, select: { workMode: true } });
      workMode = (u?.workMode as typeof workMode) ?? "WFH";
    }

    const plan = await prisma.dailyPlan.upsert({
      where: { userId_date: { userId, date } },
      create: {
        userId,
        date,
        workMode,
        topPriorities: data.topPriorities ?? [],
        morningNote: data.morningNote ?? null,
        eveningNote: (data.eveningNote ?? Prisma.JsonNull) as Prisma.InputJsonValue,
      },
      update: {
        ...(data.workMode !== undefined ? { workMode: data.workMode } : {}),
        ...(data.topPriorities !== undefined ? { topPriorities: data.topPriorities } : {}),
        ...(data.morningNote !== undefined ? { morningNote: data.morningNote } : {}),
        ...(data.eveningNote !== undefined
          ? { eveningNote: (data.eveningNote ?? Prisma.JsonNull) as Prisma.InputJsonValue }
          : {}),
      },
    });
    return NextResponse.json(plan);
  } catch (err) {
    return toErrorResponse(err);
  }
}
