import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { goalUpdateSchema } from "@/lib/validations/goal";

type Params = { params: Promise<{ id: string }> };

async function ensureOwned(userId: string, id: string) {
  const g = await prisma.goal.findUnique({ where: { id }, select: { userId: true } });
  if (!g) throw new HttpError(404, "Goal not found");
  if (g.userId !== userId) throw new HttpError(403, "Forbidden");
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    const body = await req.json();
    const data = goalUpdateSchema.parse(body);

    const updateData: Record<string, unknown> = {};
    if (data.title !== undefined) updateData.title = data.title;
    if (data.description !== undefined) updateData.description = data.description || null;
    if (data.category !== undefined) updateData.category = data.category;
    if (data.horizon !== undefined) updateData.horizon = data.horizon;
    if (data.targetDate !== undefined) {
      updateData.targetDate = data.targetDate ? new Date(data.targetDate as string) : null;
    }
    if (data.progress !== undefined) updateData.progress = data.progress;
    if (data.unit !== undefined) updateData.unit = data.unit || null;
    if (data.targetValue !== undefined) updateData.targetValue = data.targetValue;
    if (data.currentValue !== undefined) updateData.currentValue = data.currentValue;
    if (data.milestones !== undefined) updateData.milestones = data.milestones;
    if (data.color !== undefined) updateData.color = data.color || null;
    if (data.archived !== undefined) updateData.archivedAt = data.archived ? new Date() : null;
    if (data.completed !== undefined) {
      updateData.completedAt = data.completed ? new Date() : null;
      if (data.completed) updateData.progress = 100;
    }

    const goal = await prisma.goal.update({ where: { id }, data: updateData });
    return NextResponse.json(goal);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    await prisma.goal.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
