import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { taskCreateSchema, PriorityEnum, TaskViewEnum } from "@/lib/validations/task";
import type { Prisma } from "@prisma/client";

function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function endOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}
function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export async function GET(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const { searchParams } = new URL(req.url);
    const view = searchParams.get("view");
    const priority = searchParams.get("priority");
    const projectId = searchParams.get("projectId");
    const search = searchParams.get("q");

    const where: Prisma.TaskWhereInput = { userId };

    const parsedView = view ? TaskViewEnum.safeParse(view) : null;
    const v = parsedView?.success ? parsedView.data : "ALL";

    const today = startOfDay();
    const todayEnd = endOfDay();

    switch (v) {
      case "TODAY":
        where.completed = false;
        where.OR = [
          { todayFlag: true },
          { dueDate: { gte: today, lte: todayEnd } },
        ];
        break;
      case "WEEK":
        where.completed = false;
        where.dueDate = { gte: today, lte: endOfDay(addDays(today, 6)) };
        break;
      case "OVERDUE":
        where.completed = false;
        where.dueDate = { lt: today, not: null };
        break;
      case "INBOX":
        where.completed = false;
        where.projectId = null;
        where.dueDate = null;
        break;
      case "COMPLETED":
        where.completed = true;
        break;
      case "ALL":
      default:
        // no extra filter
        break;
    }

    if (priority && PriorityEnum.safeParse(priority).success) {
      where.priority = priority as Prisma.TaskWhereInput["priority"];
    }
    if (projectId) where.projectId = projectId;
    if (search) where.title = { contains: search, mode: "insensitive" };

    const tasks = await prisma.task.findMany({
      where,
      orderBy: [
        { completed: "asc" },
        { todayFlag: "desc" },
        { priority: "asc" },
        { dueDate: { sort: "asc", nulls: "last" } },
        { order: "asc" },
        { createdAt: "desc" },
      ],
      include: {
        project: { select: { id: true, title: true, emoji: true, color: true } },
        _count: { select: { subtasks: true } },
      },
    });

    return NextResponse.json(tasks);
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json();
    const data = taskCreateSchema.parse(body);

    // If projectId given, verify ownership
    if (data.projectId) {
      const proj = await prisma.project.findUnique({
        where: { id: data.projectId },
        select: { userId: true },
      });
      if (!proj || proj.userId !== userId) {
        return NextResponse.json({ error: "Invalid project" }, { status: 400 });
      }
    }

    const due =
      data.dueDate && typeof data.dueDate === "string" && data.dueDate.length > 0
        ? new Date(data.dueDate)
        : data.dueDate instanceof Date
          ? data.dueDate
          : null;

    const task = await prisma.task.create({
      data: {
        userId,
        title: data.title,
        notes: data.notes || null,
        priority: data.priority ?? "P3",
        dueDate: due,
        todayFlag: data.todayFlag ?? false,
        completed: data.completed ?? false,
        completedAt: data.completed ? new Date() : null,
        projectId: data.projectId ?? null,
        order: data.order ?? 0,
      },
      include: {
        project: { select: { id: true, title: true, emoji: true, color: true } },
        _count: { select: { subtasks: true } },
      },
    });

    return NextResponse.json(task, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
