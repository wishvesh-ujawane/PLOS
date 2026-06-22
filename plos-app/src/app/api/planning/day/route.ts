import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { dayQuerySchema } from "@/lib/validations/planning";
import type { TemplateSlot } from "@/lib/validations/timeBlock";
import { DEFAULT_TEMPLATES, autoWorkMode } from "@/lib/planning/timeBlocks";
import { mergeDay } from "@/lib/planning/merge";

// Reads the session cookie via requireUserId() — inherently dynamic.
export const dynamic = "force-dynamic";

/**
 * GET /api/planning/day?date=YYYY-MM-DD&workMode=...
 *
 * Returns the merged view of a day: the user's WorkMode template slots
 * (loaded from `TimeBlockTemplate` or the bundled defaults) merged with
 * the per-date `TimeBlock` rows that override them. Also returns the
 * day's top priorities from `DailyPlan`.
 *
 * No writes. Always returns something — even on a brand-new account the
 * default template fills the day so the dashboard never looks empty.
 * (ADL #33 — template-as-source + per-date overrides.)
 */
export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const parsed = dayQuerySchema.parse({
      date: searchParams.get("date") ?? "",
      workMode: searchParams.get("workMode") ?? undefined,
    });

    // Parse as UTC midnight to match POST /api/time-blocks (which uses
    // `new Date(data.date)`) — Prisma's `@db.Date` column round-trips the
    // UTC calendar date, so any other parsing risks a one-day skew in
    // positive timezones (e.g. IST).
    const dateObj = new Date(parsed.date);

    // Resolve workMode: explicit query param > user's default mapped via weekday.
    let workMode = parsed.workMode;
    if (!workMode) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { workMode: true },
      });
      workMode = autoWorkMode(dateObj, user?.workMode ?? "WFH");
    }

    const [tpl, rows, dailyPlan] = await Promise.all([
      prisma.timeBlockTemplate.findUnique({
        where: { userId_workMode: { userId, workMode } },
      }),
      prisma.timeBlock.findMany({
        where: { userId, date: dateObj },
        orderBy: { startMin: "asc" },
      }),
      prisma.dailyPlan.findUnique({
        where: { userId_date: { userId, date: dateObj } },
        select: { topPriorities: true },
      }),
    ]);

    const slots: TemplateSlot[] =
      (tpl?.slots as unknown as TemplateSlot[] | null) ?? DEFAULT_TEMPLATES[workMode];

    const blocks = mergeDay(slots, rows);

    const topPriorities = Array.isArray(dailyPlan?.topPriorities)
      ? (dailyPlan!.topPriorities as unknown[]).filter(
          (p): p is string => typeof p === "string" && p.trim().length > 0,
        )
      : [];

    return NextResponse.json({
      date: parsed.date,
      workMode,
      blocks,
      topPriorities,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
