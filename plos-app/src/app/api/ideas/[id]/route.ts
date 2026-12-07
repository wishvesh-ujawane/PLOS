import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { ideaUpdateSchema } from "@/lib/validations/idea";

type Params = { params: Promise<{ id: string }> };

async function ensureOwned(userId: string, id: string) {
  const i = await prisma.idea.findUnique({ where: { id }, select: { userId: true } });
  if (!i) throw new HttpError(404, "Idea not found");
  if (i.userId !== userId) throw new HttpError(403, "Forbidden");
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    const body = await req.json();
    const data = ideaUpdateSchema.parse(body);

    const updateData: Record<string, unknown> = {};
    if (data.content !== undefined) updateData.content = data.content;
    if (data.tags !== undefined) updateData.tags = data.tags;
    if (data.promotedToProjectId !== undefined)
      updateData.promotedToProjectId = data.promotedToProjectId;
    if (data.archived !== undefined) updateData.archivedAt = data.archived ? new Date() : null;

    const idea = await prisma.idea.update({ where: { id }, data: updateData });
    return NextResponse.json(idea);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    await prisma.idea.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
