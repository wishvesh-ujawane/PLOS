import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { generateDaySchema, type TemplateSlot } from "@/lib/validations/timeBlock";
import { DEFAULT_TEMPLATES, autoWorkMode } from "@/lib/planning/timeBlocks";
import type { WorkMode } from "@/generated/prisma/client";

/**
 * POST /api/time-blocks/generate
 * Materialises TimeBlock rows for a date from the user's template (or default).
 *  - default: only adds slots if the day is currently empty
 *  - replace: true → deletes existing template-sourced blocks and re-creates them
 *    (manual/AI blocks are preserved)
 */
export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = generateDaySchema.parse(body);

    const date = new Date(data.date);

    // Resolve workMode: explicit > auto from weekday using user's default
    let workMode: WorkMode;
    if (data.workMode) {
      workMode = data.workMode;
    } else {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { workMode: true },
      });
      workMode = autoWorkMode(date, user?.workMode ?? "WFH");
    }

    // Load template (fall back to DEFAULT_TEMPLATES)
    const tpl = await prisma.timeBlockTemplate.findUnique({
      where: { userId_workMode: { userId, workMode } },
    });
    const slots: TemplateSlot[] =
      (tpl?.slots as unknown as TemplateSlot[] | null) ?? DEFAULT_TEMPLATES[workMode];

    const existing = await prisma.timeBlock.findMany({
      where: { userId, date },
      select: { id: true, source: true },
    });

    if (existing.length > 0 && !data.replace) {
      return NextResponse.json(
        { error: "Day already planned. Pass replace=true to regenerate." },
        { status: 409 },
      );
    }

    if (data.replace) {
      // Only blow away template-sourced blocks; keep manual / AI / calendar
      await prisma.timeBlock.deleteMany({
        where: { userId, date, source: "TEMPLATE" },
      });
    }

    // Skip slots that overlap any kept block to avoid clobbering
    const kept = data.replace
      ? await prisma.timeBlock.findMany({
          where: { userId, date },
          select: { startMin: true, endMin: true },
        })
      : [];

    const slotsToCreate = slots.filter(
      (s) => !kept.some((k) => s.startMin < k.endMin && s.endMin > k.startMin),
    );

    if (slotsToCreate.length === 0) {
      return NextResponse.json({ created: 0, workMode, slots: [] });
    }

    await prisma.timeBlock.createMany({
      data: slotsToCreate.map((s) => ({
        userId,
        date,
        startMin: s.startMin,
        endMin: s.endMin,
        title: s.title,
        kind: s.kind,
        color: s.color ?? null,
        notes: s.notes ?? null,
        flex: s.flex,
        locked: false,
        source: "TEMPLATE" as const,
        projectId: s.projectId ?? null,
        habitId: s.habitId ?? null,
        templateSlotId: s.id,
      })),
    });

    return NextResponse.json({ created: slotsToCreate.length, workMode });
  } catch (err) {
    return toErrorResponse(err);
  }
}
