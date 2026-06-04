import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { projectUpdateSchema } from "@/lib/validations/project";

type Params = { params: Promise<{ id: string }> };

async function ensureOwned(userId: string, id: string) {
  const proj = await prisma.project.findUnique({ where: { id }, select: { userId: true } });
  if (!proj) throw new HttpError(404, "Project not found");
  if (proj.userId !== userId) throw new HttpError(403, "Forbidden");
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);

    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        subtasks: { orderBy: { order: "asc" } },
        tasks: { orderBy: { createdAt: "desc" }, take: 50 },
      },
    });
    return NextResponse.json(project);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    const body = await req.json();
    const data = projectUpdateSchema.parse(body);

    const updateData: Record<string, unknown> = {};
    if (data.title !== undefined) updateData.title = data.title;
    if (data.description !== undefined) updateData.description = data.description || null;
    if (data.type !== undefined) updateData.type = data.type;
    if (data.status !== undefined) updateData.status = data.status;
    if (data.milestones !== undefined) updateData.milestones = data.milestones;
    if (data.notes !== undefined) updateData.notes = data.notes || null;
    if (data.color !== undefined) updateData.color = data.color || null;
    if (data.emoji !== undefined) updateData.emoji = data.emoji || null;

    const project = await prisma.project.update({ where: { id }, data: updateData });
    return NextResponse.json(project);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    await prisma.project.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
