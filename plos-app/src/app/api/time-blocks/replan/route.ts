import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { replanSchema } from "@/lib/validations/timeBlock";
import { replanDay, type BlockLike } from "@/lib/planning/timeBlocks";

/**
 * POST /api/time-blocks/replan
 * Inserts a new busy window and shifts flex blocks around it.
 * Returns the result without committing if `dryRun=true` (query param).
 */
export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const dryRun = new URL(req.url).searchParams.get("dryRun") === "1";

    const body = await req.json();
    const data = replanSchema.parse(body);

    if (data.busy.endMin <= data.busy.startMin) {
      return NextResponse.json({ error: "busy.endMin must be > busy.startMin" }, { status: 422 });
    }

    const date = new Date(data.date);
    const blocks = await prisma.timeBlock.findMany({
      where: { userId, date },
      orderBy: { startMin: "asc" },
    });

    const result = replanDay<BlockLike & { id: string }>(
      blocks.map((b) => ({
        id: b.id,
        startMin: b.startMin,
        endMin: b.endMin,
        title: b.title,
        kind: b.kind,
        flex: b.flex,
        locked: b.locked,
      })),
      { startMin: data.busy.startMin, endMin: data.busy.endMin },
    );

    if (dryRun) {
      return NextResponse.json({ ...result, dryRun: true });
    }

    // Commit
    await prisma.$transaction([
      // 1. Shift moved blocks
      ...result.shifted.map((s) =>
        prisma.timeBlock.update({
          where: { id: s.id },
          data: { startMin: s.newStart, endMin: s.newEnd, source: "AI" },
        }),
      ),
      // 2. Soft-drop = mark as flex+notes; don't delete, let user decide
      ...result.dropped.map((d) =>
        prisma.timeBlock.update({
          where: { id: d.id },
          data: {
            notes: `[Re-plan ${data.date}] no slot found around busy window — please reschedule manually`,
          },
        }),
      ),
      // 3. Insert the busy block itself
      prisma.timeBlock.create({
        data: {
          userId,
          date,
          startMin: data.busy.startMin,
          endMin: data.busy.endMin,
          title: data.busy.title,
          kind: data.busy.kind,
          notes: data.busy.notes ?? null,
          flex: false,
          locked: true,
          source: "AI",
        },
      }),
    ]);

    // Optionally delete the dropped blocks instead of soft-mark?
    // For now we keep them with a note; the UI will surface a banner.

    return NextResponse.json({
      committed: true,
      kept: result.kept.length,
      shifted: result.shifted.length,
      dropped: result.dropped.length,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
