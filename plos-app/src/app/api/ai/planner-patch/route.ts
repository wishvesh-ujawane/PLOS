import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse, HttpError } from "@/lib/api";
import { plannerPatchRequestSchema } from "@/lib/validations/planning";
import type { TemplateSlot } from "@/lib/validations/timeBlock";
import { DEFAULT_TEMPLATES, autoWorkMode } from "@/lib/planning/timeBlocks";
import { mergeDay } from "@/lib/planning/merge";
import { plannerPatch, PlannerPatchError } from "@/lib/ai/plannerPatch";
import type { Prisma, WorkMode } from "@/generated/prisma/client";

/**
 * POST /api/ai/planner-patch
 * Body: { date: "YYYY-MM-DD", message: "..." }
 *
 * Asks Ollama for a small edit to the day (add / move / set-priorities),
 * applies the accepted subset to the database, and returns the new merged
 * day plus a human-readable reply.
 *
 * Single-turn — no streaming — designed for an 8B local model on a modest
 * GPU. The model only has to produce a tiny JSON envelope; the heavy
 * lifting (overlap detection, persistence) happens server-side. (ADL #33.)
 */
export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const { date, message } = plannerPatchRequestSchema.parse(body);
    // Parse as UTC midnight to match POST /api/time-blocks and
    // GET /api/planning/day — the @db.Date column stores a UTC calendar
    // date, so any local-midnight parse skews by one day in positive
    // timezones.
    const dateObj = new Date(date);

    // Resolve WorkMode from the user's default mapped through the weekday.
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { workMode: true },
    });
    const workMode: WorkMode = autoWorkMode(dateObj, user?.workMode ?? "WFH");

    // Load current merged day + priorities (single round-trip).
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
    const current = mergeDay(slots, rows);
    const topPriorities = Array.isArray(dailyPlan?.topPriorities)
      ? (dailyPlan!.topPriorities as unknown[]).filter(
          (p): p is string => typeof p === "string" && p.trim().length > 0,
        )
      : [];

    // Ask the LLM for the patch.
    const { envelope, rejections } = await plannerPatch({
      userId,
      date,
      workMode,
      message,
      current,
      topPriorities,
    });

    // Apply each surviving action.
    const created: string[] = [];
    const moved: string[] = [];
    let prioritiesUpdated = false;

    for (const action of envelope.actions) {
      if (action.type === "add_block") {
        const row = await prisma.timeBlock.create({
          data: {
            userId,
            date: dateObj,
            startMin: action.startMin,
            endMin: action.endMin,
            title: action.title,
            kind: action.kind,
            notes: action.notes ?? null,
            flex: true,
            locked: false,
            source: "AI",
          },
          select: { id: true },
        });
        created.push(row.id);
      } else if (action.type === "move_block") {
        if (action.targetId.startsWith("tpl:")) {
          // Moving a template slot → materialise a new TimeBlock at the new
          // time that will eclipse the template slot in the merged view.
          const slotId = action.targetId.slice(4);
          const slot = slots.find((s) => s.id === slotId);
          if (!slot) continue;
          const row = await prisma.timeBlock.create({
            data: {
              userId,
              date: dateObj,
              startMin: action.startMin,
              endMin: action.endMin,
              title: slot.title,
              kind: slot.kind,
              color: slot.color ?? null,
              notes: slot.notes ?? null,
              flex: slot.flex,
              locked: false,
              source: "AI",
              templateSlotId: slot.id,
              projectId: slot.projectId ?? null,
              habitId: slot.habitId ?? null,
            },
            select: { id: true },
          });
          moved.push(row.id);
        } else {
          await prisma.timeBlock.updateMany({
            where: { id: action.targetId, userId },
            data: { startMin: action.startMin, endMin: action.endMin },
          });
          moved.push(action.targetId);
        }
      } else if (action.type === "set_priorities") {
        const nextPriorities = action.priorities.slice(0, 3);
        await prisma.dailyPlan.upsert({
          where: { userId_date: { userId, date: dateObj } },
          create: {
            userId,
            date: dateObj,
            workMode,
            topPriorities: nextPriorities as unknown as Prisma.InputJsonValue,
          },
          update: {
            topPriorities: nextPriorities as unknown as Prisma.InputJsonValue,
          },
        });
        prioritiesUpdated = true;
      }
    }

    // Re-load the merged day so the client gets the post-patch view.
    const freshRows = await prisma.timeBlock.findMany({
      where: { userId, date: dateObj },
      orderBy: { startMin: "asc" },
    });
    const freshPriorities = prioritiesUpdated
      ? (
          await prisma.dailyPlan.findUnique({
            where: { userId_date: { userId, date: dateObj } },
            select: { topPriorities: true },
          })
        )?.topPriorities
      : dailyPlan?.topPriorities;

    return NextResponse.json({
      date,
      workMode,
      reply: envelope.reply,
      actions: envelope.actions,
      rejections,
      applied: {
        created,
        moved,
        prioritiesUpdated,
      },
      blocks: mergeDay(slots, freshRows),
      topPriorities: Array.isArray(freshPriorities)
        ? (freshPriorities as unknown[]).filter(
            (p): p is string => typeof p === "string" && p.trim().length > 0,
          )
        : [],
    });
  } catch (err) {
    if (err instanceof PlannerPatchError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    if (err instanceof HttpError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return toErrorResponse(err);
  }
}
