import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { timeBlockUpdateSchema } from "@/lib/validations/timeBlock";

type Params = { params: Promise<{ id: string }> };

async function ensureOwned(userId: string, id: string) {
  const b = await prisma.timeBlock.findUnique({ where: { id }, select: { userId: true } });
  if (!b) throw new HttpError(404, "Block not found");
  if (b.userId !== userId) throw new HttpError(403, "Forbidden");
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    const body = await req.json();
    const data = timeBlockUpdateSchema.parse(body);

    const updateData: Record<string, unknown> = {};
    if (data.date !== undefined) updateData.date = new Date(data.date);
    if (data.startMin !== undefined) updateData.startMin = data.startMin;
    if (data.endMin !== undefined) updateData.endMin = data.endMin;
    if (data.title !== undefined) updateData.title = data.title;
    if (data.kind !== undefined) updateData.kind = data.kind;
    if (data.color !== undefined) updateData.color = data.color;
    if (data.notes !== undefined) updateData.notes = data.notes;
    if (data.flex !== undefined) updateData.flex = data.flex;
    if (data.locked !== undefined) updateData.locked = data.locked;
    if (data.completed !== undefined) updateData.completed = data.completed;
    if (data.source !== undefined) updateData.source = data.source;
    if (data.projectId !== undefined) updateData.projectId = data.projectId;
    if (data.taskId !== undefined) updateData.taskId = data.taskId;
    if (data.habitId !== undefined) updateData.habitId = data.habitId;

    if (
      updateData.startMin !== undefined &&
      updateData.endMin !== undefined &&
      (updateData.endMin as number) <= (updateData.startMin as number)
    ) {
      throw new HttpError(422, "endMin must be greater than startMin");
    }

    const block = await prisma.timeBlock.update({ where: { id }, data: updateData });
    return NextResponse.json(block);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    await prisma.timeBlock.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
