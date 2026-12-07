import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { healthLogCreateSchema, HealthTypeEnum } from "@/lib/validations/health";
import type { Prisma, HealthType } from "@/generated/prisma/client";

function dayKey(d: Date) {
  return d.toISOString().slice(0, 10);
}

/**
 * GET /api/health
 *  - default: last 7 days summary grouped by type+date
 *  - ?type=STEPS&days=30 → just that type
 *  - ?raw=1 → raw logs
 */
export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const typeParam = searchParams.get("type");
    const days = Math.min(Math.max(Number(searchParams.get("days") ?? 7), 1), 90);
    const raw = searchParams.get("raw") === "1";

    const since = new Date();
    since.setHours(0, 0, 0, 0);
    since.setDate(since.getDate() - (days - 1));

    const where: Prisma.HealthLogWhereInput = { userId, date: { gte: since } };
    const t = typeParam ? HealthTypeEnum.safeParse(typeParam) : null;
    if (t?.success) where.type = t.data;

    const logs = await prisma.healthLog.findMany({
      where,
      orderBy: { date: "desc" },
    });

    if (raw) return NextResponse.json(logs);

    // Build daily series: { type: { [YYYY-MM-DD]: total } }
    const series: Record<HealthType, Record<string, number>> = {
      STEPS: {},
      SLEEP: {},
      WATER: {},
      WORKOUT: {},
      WEIGHT: {},
      MOOD: {},
    };
    for (const log of logs) {
      const key = dayKey(log.date);
      const bucket = series[log.type];
      // STEPS/WATER/WORKOUT sum; SLEEP/WEIGHT/MOOD take latest (which is the first due to desc order)
      if (log.type === "STEPS" || log.type === "WATER" || log.type === "WORKOUT") {
        bucket[key] = (bucket[key] ?? 0) + log.value;
      } else if (bucket[key] === undefined) {
        bucket[key] = log.value;
      }
    }

    // Build day list
    const dayList: string[] = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(since);
      d.setDate(since.getDate() + i);
      dayList.push(dayKey(d));
    }

    // Today's snapshot
    const todayKey = dayKey(new Date());
    const today = {
      steps: series.STEPS[todayKey] ?? 0,
      sleep: series.SLEEP[todayKey] ?? 0,
      water: series.WATER[todayKey] ?? 0,
      workout: series.WORKOUT[todayKey] ?? 0,
      weight: series.WEIGHT[todayKey] ?? null,
      mood: series.MOOD[todayKey] ?? null,
    };

    return NextResponse.json({ days: dayList, series, today, totalLogs: logs.length });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = healthLogCreateSchema.parse(body);

    const log = await prisma.healthLog.create({
      data: {
        userId,
        type: data.type,
        date: new Date(data.date),
        value: data.value,
        unit: data.unit || null,
        note: data.note || null,
      },
    });
    return NextResponse.json(log, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
