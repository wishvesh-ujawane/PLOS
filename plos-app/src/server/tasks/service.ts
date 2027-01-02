import "server-only";
import type { Prisma, Subtask, Task } from "@/generated/prisma/client";
import { addDays, fromDbDate, istDayRange, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { WEEK_DAYS, isOverdue, nextRepeatDate, repeatDayOf, type TaskView } from "@/lib/tasks";
import type {
  SubtaskCreateInput,
  SubtaskUpdateInput,
  TaskCreateInput,
  TaskUpdateInput,
  TasksQuery,
} from "@/lib/validations/task";
import { assertSaved, atVersion } from "@/lib/versions";
import { removeLinks } from "@/server/links/remove";

/**
 * Tasks and subtasks (PRD FR-TSK-01..03, API §7.5). Every id is looked up with
 * the owner; anything not owned is NOT_FOUND (API §2.2). Days are IST.
 */
const DEFAULT_LIMIT = 50;
const TASK_NOT_FOUND = "This task doesn't exist.";

type Tx = Prisma.TransactionClient;

const LIST_INCLUDE = {
  project: { select: { id: true, title: true } },
  subtasks: { select: { completedAt: true } },
} satisfies Prisma.TaskInclude;

type TaskWithRelations = Task & {
  project: { id: string; title: string } | null;
  subtasks: Array<Pick<Subtask, "completedAt">>;
};

export interface SubtaskDto {
  id: string;
  taskId: string;
  title: string;
  completedAt: string | null;
  sortOrder: number;
}

export interface TaskDto {
  id: string;
  title: string;
  notes: string | null;
  priority: Task["priority"];
  dueDate: string | null;
  plannedFor: string | null;
  estimateMin: number | null;
  repeatRule: Task["repeatRule"];
  completedAt: string | null;
  sortOrder: number;
  source: Task["source"];
  pillarId: string | null;
  projectId: string | null;
  goalId: string | null;
  businessId: string | null;
  personId: string | null;
  createdAt: string;
  updatedAt: string;
  isOverdue: boolean;
  /** Set while an AI-created task can still be undone (DESIGN §3.5). */
  aiBadge: { actionId: string; undoUntil: string } | null;
  subtaskCounts: { done: number; total: number };
  project: { id: string; title: string } | null;
}

export interface TaskDetailDto extends TaskDto {
  subtasks: SubtaskDto[];
}

const day = (d: Date | null) => (d ? fromDbDate(d) : null);

function toTaskDto(t: TaskWithRelations, today: string, now = new Date()): TaskDto {
  const dueDate = day(t.dueDate);
  return {
    id: t.id,
    title: t.title,
    notes: t.notes,
    priority: t.priority,
    dueDate,
    plannedFor: day(t.plannedFor),
    estimateMin: t.estimateMin,
    repeatRule: t.repeatRule,
    completedAt: t.completedAt?.toISOString() ?? null,
    sortOrder: t.sortOrder,
    source: t.source,
    pillarId: t.pillarId,
    projectId: t.projectId,
    goalId: t.goalId,
    businessId: t.businessId,
    personId: t.personId,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    isOverdue: isOverdue(dueDate, t.completedAt !== null, today),
    aiBadge:
      t.aiActionId && t.undoUntil && t.undoUntil > now
        ? { actionId: t.aiActionId, undoUntil: t.undoUntil.toISOString() }
        : null,
    subtaskCounts: {
      done: t.subtasks.filter((s) => s.completedAt !== null).length,
      total: t.subtasks.length,
    },
    project: t.project,
  };
}

function toSubtaskDto(s: Subtask): SubtaskDto {
  return {
    id: s.id,
    taskId: s.taskId,
    title: s.title,
    completedAt: s.completedAt?.toISOString() ?? null,
    sortOrder: s.sortOrder,
  };
}

/** The filter for a view (API §7.5). "Planned for" a past day no longer counts as planned. */
export function viewWhere(view: TaskView, today: string): Prisma.TaskWhereInput {
  const t = toDbDate(today);
  const weekEnd = toDbDate(addDays(today, WEEK_DAYS - 1));
  const open = { completedAt: null };
  switch (view) {
    case "TODAY":
      return { ...open, OR: [{ dueDate: { lte: t } }, { plannedFor: t }] };
    case "WEEK":
      return {
        ...open,
        OR: [{ dueDate: { gte: t, lte: weekEnd } }, { plannedFor: { gte: t, lte: weekEnd } }],
      };
    case "OVERDUE":
      return { ...open, dueDate: { lt: t } };
    case "INBOX":
      return {
        ...open,
        dueDate: null,
        projectId: null,
        OR: [{ plannedFor: null }, { plannedFor: { lt: t } }],
      };
    case "ALL":
      return open;
    case "DONE":
      return { completedAt: { not: null } };
  }
}

function viewOrder(view: TaskView): Prisma.TaskOrderByWithRelationInput[] {
  if (view === "DONE") return [{ completedAt: "desc" }, { id: "desc" }];
  return [
    { dueDate: { sort: "asc", nulls: "last" } },
    { priority: "asc" },
    { sortOrder: "asc" },
    { createdAt: "asc" },
    { id: "asc" },
  ];
}

/** Lists a view; the cursor is an opaque offset (stable because every order ends with `id`). */
export async function listTasks(
  userId: string,
  query: TasksQuery,
  today = todayIst(),
): Promise<{ items: TaskDto[]; nextCursor: string | null }> {
  const view = query.view ?? "TODAY";
  const limit = query.limit ?? DEFAULT_LIMIT;
  const offset = query.cursor ? Number(query.cursor) : 0;
  const rows = await prisma.task.findMany({
    where: {
      userId,
      ...viewWhere(view, today),
      ...(query.pillarId ? { pillarId: query.pillarId } : {}),
      ...(query.projectId ? { projectId: query.projectId } : {}),
      ...(query.goalId ? { goalId: query.goalId } : {}),
      ...(query.businessId ? { businessId: query.businessId } : {}),
      ...(query.source ? { source: query.source } : {}),
    },
    orderBy: viewOrder(view),
    include: LIST_INCLUDE,
    skip: offset,
    take: limit + 1,
  });
  const now = new Date();
  return {
    items: rows.slice(0, limit).map((t) => toTaskDto(t, today, now)),
    nextCursor: rows.length > limit ? String(offset + limit) : null,
  };
}

/**
 * Open tasks in the Today view for `date` (overdue, due or planned that day), in
 * Today order, leaving out `excludeIds`. Used by planning (FR-PLN-05..06, FR-PLN-10).
 */
export async function todayTasks(
  userId: string,
  date: string,
  options: { excludeIds?: string[]; limit?: number } = {},
): Promise<TaskDto[]> {
  const rows = await prisma.task.findMany({
    where: {
      userId,
      ...viewWhere("TODAY", date),
      ...(options.excludeIds?.length ? { id: { notIn: options.excludeIds } } : {}),
    },
    orderBy: viewOrder("TODAY"),
    include: LIST_INCLUDE,
    take: options.limit ?? 20,
  });
  const now = new Date();
  return rows.map((t) => toTaskDto(t, date, now));
}

export interface TaskDayCounts {
  /** Completed during the IST day, whenever they were due. */
  done: number;
  /** Still open and due or planned that day (overdue ones are counted apart). */
  open: number;
  overdue: number;
}

/** Counts for the Board's "Today's progress" (FR-BRD-10). */
export async function taskDayCounts(userId: string, date: string): Promise<TaskDayCounts> {
  const t = toDbDate(date);
  const { start, end } = istDayRange(date);
  const [done, open, overdue] = await Promise.all([
    prisma.task.count({ where: { userId, completedAt: { gte: start, lt: end } } }),
    prisma.task.count({
      where: { userId, completedAt: null, OR: [{ dueDate: t }, { plannedFor: t }] },
    }),
    prisma.task.count({ where: { userId, ...viewWhere("OVERDUE", date) } }),
  ]);
  return { done, open, overdue };
}

async function ownedTask(userId: string, id: string): Promise<TaskWithRelations> {
  const task = await prisma.task.findFirst({ where: { id, userId }, include: LIST_INCLUDE });
  if (!task) throw new AppError("NOT_FOUND", TASK_NOT_FOUND);
  return task;
}

export interface TaskRangeRow {
  id: string;
  title: string;
  pillarId: string | null;
}

/**
 * Tasks for a range of IST days (weekly review, FR-REV-02): `done` were
 * completed in the range; `slipped` were due in the range and not done in it.
 */
export async function taskRangeSummary(
  userId: string,
  from: string,
  to: string,
): Promise<{ done: TaskRangeRow[]; slipped: TaskRangeRow[] }> {
  const start = istDayRange(from).start;
  const end = istDayRange(to).end;
  const select = { id: true, title: true, pillarId: true } as const;
  const [done, slipped] = await Promise.all([
    prisma.task.findMany({
      where: { userId, completedAt: { gte: start, lt: end } },
      orderBy: { completedAt: "asc" },
      select,
    }),
    prisma.task.findMany({
      where: {
        userId,
        dueDate: { gte: toDbDate(from), lte: toDbDate(to) },
        OR: [{ completedAt: null }, { completedAt: { gte: end } }],
      },
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
      select,
    }),
  ]);
  return { done, slipped };
}

export async function getTask(userId: string, id: string): Promise<TaskDetailDto> {
  const task = await ownedTask(userId, id);
  const subtasks = await prisma.subtask.findMany({
    where: { userId, taskId: id },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
  return { ...toTaskDto(task, todayIst()), subtasks: subtasks.map(toSubtaskDto) };
}

type Links = Pick<TaskCreateInput, "pillarId" | "projectId" | "goalId" | "businessId" | "personId">;

/** Linked ids must belong to the owner (API §2.2 rule 3). */
async function checkLinks(userId: string, links: Links): Promise<void> {
  const checks: Array<[string | null | undefined, () => Promise<unknown>, string]> = [
    [
      links.pillarId,
      () =>
        prisma.pillar.findFirst({ where: { id: links.pillarId!, userId }, select: { id: true } }),
      "This pillar doesn't exist.",
    ],
    [
      links.projectId,
      () =>
        prisma.project.findFirst({ where: { id: links.projectId!, userId }, select: { id: true } }),
      "This project doesn't exist.",
    ],
    [
      links.goalId,
      () => prisma.goal.findFirst({ where: { id: links.goalId!, userId }, select: { id: true } }),
      "This goal doesn't exist.",
    ],
    [
      links.businessId,
      () =>
        prisma.business.findFirst({
          where: { id: links.businessId!, userId },
          select: { id: true },
        }),
      "This business doesn't exist.",
    ],
    [
      links.personId,
      () =>
        prisma.person.findFirst({ where: { id: links.personId!, userId }, select: { id: true } }),
      "This person doesn't exist.",
    ],
  ];
  for (const [value, find, message] of checks) {
    if (value && !(await find())) throw new AppError("NOT_FOUND", message);
  }
}

function dateField(value: string | null | undefined): Date | null | undefined {
  return value === undefined ? undefined : value === null ? null : toDbDate(value);
}

export async function createTask(userId: string, input: TaskCreateInput): Promise<TaskDto> {
  await checkLinks(userId, input);
  const task = await prisma.task.create({
    data: {
      userId,
      title: input.title,
      notes: input.notes ?? null,
      priority: input.priority ?? "P3",
      dueDate: dateField(input.dueDate) ?? null,
      plannedFor: dateField(input.plannedFor) ?? null,
      estimateMin: input.estimateMin ?? null,
      repeatRule: input.repeatRule ?? "NONE",
      repeatDay: repeatDayOf(input.repeatRule ?? "NONE", input.dueDate ?? input.plannedFor ?? null),
      pillarId: input.pillarId ?? null,
      projectId: input.projectId ?? null,
      goalId: input.goalId ?? null,
      businessId: input.businessId ?? null,
      personId: input.personId ?? null,
    },
    include: LIST_INCLUDE,
  });
  return toTaskDto(task, todayIst());
}

export async function updateTask(
  userId: string,
  id: string,
  input: TaskUpdateInput,
): Promise<TaskDto> {
  const current = await ownedTask(userId, id);
  await checkLinks(userId, input);
  const { dueDate, plannedFor, expectedUpdatedAt, ...rest } = input;
  // The form sends every field, so only a real change of rule or due date moves the
  // repeat day: saving a 28 Feb repeat of a "31st" task again keeps the 31st.
  const rule = input.repeatRule ?? current.repeatRule;
  const due = dueDate === undefined ? day(current.dueDate) : dueDate;
  const planned = plannedFor === undefined ? day(current.plannedFor) : plannedFor;
  const rescheduled = rule !== current.repeatRule || due !== day(current.dueDate);
  const { count } = await prisma.task.updateMany({
    where: { id, userId, ...atVersion(expectedUpdatedAt) },
    data: {
      ...rest,
      dueDate: dateField(dueDate),
      plannedFor: dateField(plannedFor),
      ...(rescheduled ? { repeatDay: repeatDayOf(rule, due ?? planned) } : {}),
    },
  });
  assertSaved(count, expectedUpdatedAt, "task");
  return toTaskDto(await ownedTask(userId, id), todayIst());
}

export async function deleteTask(userId: string, id: string): Promise<null> {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.task.deleteMany({ where: { id, userId } });
    if (count === 0) throw new AppError("NOT_FOUND", TASK_NOT_FOUND);
    await removeLinks(tx, userId, "task", id);
  });
  return null;
}

/**
 * The writes of "done", inside the caller's transaction (planning finishes a
 * block and its task together). Returns the id of the next repeat, if one was
 * created; nothing changes when the task is already done.
 */
export async function completeTaskIn(
  tx: Tx,
  userId: string,
  id: string,
  now: Date,
): Promise<string | null> {
  const claimed = await tx.task.updateMany({
    where: { id, userId, completedAt: null },
    data: { completedAt: now },
  });
  if (claimed.count !== 1) return null;
  // Finishing a task finishes its time blocks too (FR-PLN-05).
  await tx.timeBlock.updateMany({
    where: { userId, taskId: id, doneAt: null },
    data: { doneAt: now },
  });

  const task = await tx.task.findFirstOrThrow({ where: { id, userId } });
  const today = todayIst(now);
  const anchor = day(task.dueDate ?? task.plannedFor);
  // Tasks made before the day was kept, or by the AI, use their own date's day.
  const repeatDay = task.repeatDay ?? repeatDayOf(task.repeatRule, anchor ?? today);
  const next = nextRepeatDate(task.repeatRule, anchor, today, repeatDay);
  if (!next) return null;
  const onlyPlanned = task.dueDate === null && task.plannedFor !== null;
  const dates = onlyPlanned
    ? { dueDate: null, plannedFor: toDbDate(next) }
    : { dueDate: toDbDate(next), plannedFor: null };
  const duplicate = await tx.task.findFirst({
    where: {
      userId,
      completedAt: null,
      title: task.title,
      repeatRule: task.repeatRule,
      ...dates,
    },
    select: { id: true },
  });
  if (duplicate) return null;
  const subtasks = await tx.subtask.findMany({
    where: { userId, taskId: id },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: { title: true, sortOrder: true },
  });
  const created = await tx.task.create({
    data: {
      userId,
      title: task.title,
      notes: task.notes,
      priority: task.priority,
      estimateMin: task.estimateMin,
      repeatRule: task.repeatRule,
      repeatDay,
      pillarId: task.pillarId,
      projectId: task.projectId,
      goalId: task.goalId,
      businessId: task.businessId,
      personId: task.personId,
      sortOrder: task.sortOrder,
      ...dates,
      subtasks: { create: subtasks.map((s) => ({ ...s, userId })) },
    },
    select: { id: true },
  });
  return created.id;
}

/** The writes of "not done any more", inside the caller's transaction. */
export async function uncompleteTaskIn(tx: Tx, userId: string, id: string): Promise<void> {
  await tx.task.updateMany({
    where: { id, userId, completedAt: { not: null } },
    data: { completedAt: null },
  });
  await tx.timeBlock.updateMany({
    where: { userId, taskId: id, doneAt: { not: null } },
    data: { doneAt: null },
  });
}

/**
 * Marks a task done, completes its time blocks and creates the next repeat
 * (FR-TSK-03). Repeat-safe: completing a done task changes nothing, and a next
 * repeat that already exists isn't created twice.
 */
export async function completeTask(
  userId: string,
  id: string,
  now = new Date(),
): Promise<{ task: TaskDto; nextTask: TaskDto | null }> {
  const existing = await ownedTask(userId, id);
  const today = todayIst(now);
  if (existing.completedAt) return { task: toTaskDto(existing, today, now), nextTask: null };

  const nextId = await prisma.$transaction((tx) => completeTaskIn(tx, userId, id, now));

  const task = await prisma.task.findFirstOrThrow({ where: { id, userId }, include: LIST_INCLUDE });
  const nextTask = nextId
    ? await prisma.task.findFirstOrThrow({ where: { id: nextId, userId }, include: LIST_INCLUDE })
    : null;
  return {
    task: toTaskDto(task, today, now),
    nextTask: nextTask ? toTaskDto(nextTask, today, now) : null,
  };
}

/** Undoes "done" and reopens its time blocks. A repeat created on completion stays (the owner can delete it). */
export async function uncompleteTask(userId: string, id: string): Promise<TaskDto> {
  await ownedTask(userId, id);
  await prisma.$transaction((tx) => uncompleteTaskIn(tx, userId, id));
  return toTaskDto(await ownedTask(userId, id), todayIst());
}

/** Sets `sortOrder` to each id's position. Every id must be the owner's. */
export async function reorderTasks(userId: string, ids: string[]): Promise<null> {
  const unique = [...new Set(ids)];
  const owned = await prisma.task.count({ where: { userId, id: { in: unique } } });
  if (owned !== unique.length) throw new AppError("NOT_FOUND", "Some of these tasks don't exist.");
  await prisma.$transaction(
    unique.map((taskId, i) =>
      prisma.task.update({ where: { id: taskId }, data: { sortOrder: i } }),
    ),
  );
  return null;
}

// Subtasks

export async function createSubtask(
  userId: string,
  taskId: string,
  input: SubtaskCreateInput,
): Promise<SubtaskDto> {
  await ownedTask(userId, taskId);
  const last = await prisma.subtask.aggregate({
    where: { userId, taskId },
    _max: { sortOrder: true },
  });
  const subtask = await prisma.subtask.create({
    data: {
      userId,
      taskId,
      title: input.title,
      completedAt: input.completed ? new Date() : null,
      sortOrder: input.sortOrder ?? (last._max.sortOrder ?? -1) + 1,
    },
  });
  return toSubtaskDto(subtask);
}

export async function updateSubtask(
  userId: string,
  id: string,
  input: SubtaskUpdateInput,
): Promise<SubtaskDto> {
  const current = await prisma.subtask.findFirst({ where: { id, userId } });
  if (!current) throw new AppError("NOT_FOUND", "This subtask doesn't exist.");
  const completedAt =
    input.completed === undefined
      ? undefined
      : input.completed
        ? (current.completedAt ?? new Date())
        : null;
  const subtask = await prisma.subtask.update({
    where: { id },
    data: { title: input.title, sortOrder: input.sortOrder, completedAt },
  });
  return toSubtaskDto(subtask);
}

export async function deleteSubtask(userId: string, id: string): Promise<null> {
  const { count } = await prisma.subtask.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", "This subtask doesn't exist.");
  return null;
}
