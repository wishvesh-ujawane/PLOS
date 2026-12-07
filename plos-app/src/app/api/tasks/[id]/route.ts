import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { taskUpdateSchema } from "@/lib/validations/task";

type Params = { params: Promise<{ id: string }> };

async function ensureOwned(userId: string, id: string) {
  const t = await prisma.task.findUnique({
    where: { id },
    select: { userId: true, completed: true },
  });
  if (!t) throw new HttpError(404, "Task not found");
  if (t.userId !== userId) throw new HttpError(403, "Forbidden");
  return t;
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    const task = await prisma.task.findUnique({
      where: { id },
      include: {
        project: { select: { id: true, title: true, emoji: true, color: true } },
        subtasks: { orderBy: { order: "asc" } },
      },
    });
    return NextResponse.json(task);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    const existing = await ensureOwned(userId, id);
    const body = await req.json();
    const data = taskUpdateSchema.parse(body);

    if (data.projectId) {
      const proj = await prisma.project.findUnique({
        where: { id: data.projectId },
        select: { userId: true },
      });
      if (!proj || proj.userId !== userId) {
        throw new HttpError(400, "Invalid project");
      }
    }

    const updateData: Record<string, unknown> = {};
    if (data.title !== undefined) updateData.title = data.title;
    if (data.notes !== undefined) updateData.notes = data.notes || null;
    if (data.priority !== undefined) updateData.priority = data.priority;
    if (data.todayFlag !== undefined) updateData.todayFlag = data.todayFlag;
    if (data.order !== undefined) updateData.order = data.order;
    if (data.projectId !== undefined) updateData.projectId = data.projectId || null;
    if (data.dueDate !== undefined) {
      if (data.dueDate === null || data.dueDate === "") {
        updateData.dueDate = null;
      } else if (typeof data.dueDate === "string") {
        updateData.dueDate = new Date(data.dueDate);
      } else if (data.dueDate instanceof Date) {
        updateData.dueDate = data.dueDate;
      }
    }
    if (data.completed !== undefined) {
      updateData.completed = data.completed;
      // Stamp completedAt transition
      if (data.completed && !existing.completed) {
        updateData.completedAt = new Date();
      } else if (!data.completed && existing.completed) {
        updateData.completedAt = null;
      }
    }

    const task = await prisma.task.update({
      where: { id },
      data: updateData,
      include: {
        project: { select: { id: true, title: true, emoji: true, color: true } },
        _count: { select: { subtasks: true } },
      },
    });
    return NextResponse.json(task);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id } = await params;
    await ensureOwned(userId, id);
    await prisma.task.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}
