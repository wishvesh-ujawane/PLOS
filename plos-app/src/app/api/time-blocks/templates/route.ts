import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { templateUpsertSchema, WorkModeEnum } from "@/lib/validations/timeBlock";
import { DEFAULT_TEMPLATES } from "@/lib/planning/timeBlocks";
import type { Prisma, WorkMode } from "@/generated/prisma/client";

// Reads the session cookie via requireUserId() — inherently dynamic.
export const dynamic = "force-dynamic";

/**
 * GET /api/time-blocks/templates           → all templates (with defaults for missing modes)
 * GET /api/time-blocks/templates?mode=WFH  → single template
 */
export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const mode = searchParams.get("mode");

    if (mode) {
      const parsed = WorkModeEnum.safeParse(mode);
      if (!parsed.success) {
        return NextResponse.json({ error: "Invalid mode" }, { status: 400 });
      }
      const tpl = await prisma.timeBlockTemplate.findUnique({
        where: { userId_workMode: { userId, workMode: parsed.data } },
      });
      return NextResponse.json(
        tpl ?? {
          workMode: parsed.data,
          slots: DEFAULT_TEMPLATES[parsed.data as WorkMode],
          isDefault: true,
          isStarter: true,
        },
      );
    }

    const rows = await prisma.timeBlockTemplate.findMany({ where: { userId } });
    const byMode = new Map(rows.map((r) => [r.workMode, r]));
    const all = (["WFH", "WFO", "SATURDAY", "SUNDAY"] as WorkMode[]).map(
      (m) =>
        byMode.get(m) ?? {
          workMode: m,
          slots: DEFAULT_TEMPLATES[m],
          isDefault: true,
          isStarter: true,
        },
    );
    return NextResponse.json(all);
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** PUT upserts a template for the given workMode. */
export async function PUT(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = templateUpsertSchema.parse(body);

    // Sanity: sort slots & ensure no overlap
    const slots = [...data.slots].sort((a, b) => a.startMin - b.startMin);
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (s.endMin <= s.startMin) {
        return NextResponse.json(
          { error: `Slot "${s.title}": end must be after start` },
          { status: 422 },
        );
      }
      if (i > 0 && s.startMin < slots[i - 1].endMin) {
        return NextResponse.json(
          { error: `Slot "${s.title}" overlaps previous slot` },
          { status: 422 },
        );
      }
    }

    const slotsJson = slots as unknown as Prisma.InputJsonValue;
    const tpl = await prisma.timeBlockTemplate.upsert({
      where: { userId_workMode: { userId, workMode: data.workMode } },
      create: {
        userId,
        workMode: data.workMode,
        slots: slotsJson,
        isDefault: data.isDefault,
      },
      update: {
        slots: slotsJson,
        isDefault: data.isDefault,
      },
    });
    return NextResponse.json(tpl);
  } catch (err) {
    return toErrorResponse(err);
  }
}
