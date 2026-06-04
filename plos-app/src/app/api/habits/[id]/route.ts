import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { habitUpdateSchema } from "@/lib/validations/habit";

type Params = { params: Promise<{ id: string }> };

async function ensureOwned(userId: string, id: string) {
  const h = await prisma.habit.findUnique({ where: { id }, select: { userId: true } });
  if (!h) throw new HttpError(404, "Habit not found");
  if (h.userId !== userId) throw new HttpError(403, "Forbidden");
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    const body = await req.json();
    const data = habitUpdateSchema.parse(body);

    const updateData: Record<string, unknown> = {};
    if (data.title !== undefined) updateData.title = data.title;
    if (data.description !== undefined) updateData.description = data.description || null;
    if (data.workModes !== undefined) updateData.workModes = data.workModes;
    if (data.isRitual !== undefined) updateData.isRitual = data.isRitual;
    if (data.ritualType !== undefined) updateData.ritualType = data.ritualType;
    if (data.color !== undefined) updateData.color = data.color || null;
    if (data.order !== undefined) updateData.order = data.order;
    if (data.archived !== undefined) {
      updateData.archivedAt = data.archived ? new Date() : null;
    }

    const habit = await prisma.habit.update({ where: { id }, data: updateData });
    return NextResponse.json(habit);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    await prisma.habit.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
