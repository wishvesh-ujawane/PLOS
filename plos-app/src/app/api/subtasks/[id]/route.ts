import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { subtaskUpdateSchema } from "@/lib/validations/project";

type Params = { params: Promise<{ id: string }> };

async function ensureOwned(userId: string, id: string) {
  const st = await prisma.subTask.findUnique({
    where: { id },
    select: {
      project: { select: { userId: true } },
      task: { select: { userId: true } },
    },
  });
  if (!st) throw new HttpError(404, "Subtask not found");
  const ownerId = st.project?.userId ?? st.task?.userId ?? null;
  if (ownerId !== userId) throw new HttpError(403, "Forbidden");
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    const data = subtaskUpdateSchema.parse(await req.json());
    const subtask = await prisma.subTask.update({ where: { id }, data });
    return NextResponse.json(subtask);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    await prisma.subTask.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
