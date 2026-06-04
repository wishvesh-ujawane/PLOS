import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { projectCreateSchema, ProjectStatusEnum, ProjectTypeEnum } from "@/lib/validations/project";

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const type = searchParams.get("type");

    const where: Record<string, unknown> = { userId };
    if (status && ProjectStatusEnum.safeParse(status).success) where.status = status;
    if (type && ProjectTypeEnum.safeParse(type).success) where.type = type;

    const projects = await prisma.project.findMany({
      where,
      orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
      include: {
        _count: { select: { tasks: true, subtasks: true } },
        subtasks: { select: { id: true, completed: true } },
      },
    });

    // Derive progress from subtasks
    const withProgress = projects.map((p) => {
      const total = p.subtasks.length;
      const done = p.subtasks.filter((s) => s.completed).length;
      return {
        ...p,
        subtasks: undefined,
        progress: total === 0 ? 0 : Math.round((done / total) * 100),
        subtaskCount: total,
        subtaskDone: done,
      };
    });

    return NextResponse.json(withProgress);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = projectCreateSchema.parse(body);

    const project = await prisma.project.create({
      data: {
        userId,
        title: data.title,
        description: data.description || null,
        type: data.type,
        status: data.status ?? "ACTIVE",
        milestones: data.milestones ?? [],
        notes: data.notes || null,
        color: data.color || null,
        emoji: data.emoji || null,
      },
    });

    return NextResponse.json(project, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
