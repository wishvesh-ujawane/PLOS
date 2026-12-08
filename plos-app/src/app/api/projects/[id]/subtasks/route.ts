import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { HttpError, requireUserId, toErrorResponse } from "@/lib/api";
import { subtaskCreateSchema } from "@/lib/validations/project";

type Params = { params: Promise<{ id: string }> };

async function ensureProjectOwned(userId: string, projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { userId: true },
  });
  if (!project) throw new HttpError(404, "Project not found");
  if (project.userId !== userId) throw new HttpError(403, "Forbidden");
}

export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id: projectId } = await params;
    await ensureProjectOwned(userId, projectId);
    const subtasks = await prisma.projectSubTask.findMany({
      where: { projectId },
      orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    });
    return NextResponse.json(subtasks);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const userId = await requireUserId();
    const { id: projectId } = await params;
    await ensureProjectOwned(userId, projectId);

    const data = subtaskCreateSchema.parse(await req.json());
    const max = await prisma.projectSubTask.aggregate({
      where: { projectId },
      _max: { order: true },
    });
    const subtask = await prisma.projectSubTask.create({
      data: { projectId, title: data.title, order: (max._max.order ?? 0) + 1 },
    });
    return NextResponse.json(subtask, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
