import "server-only";
import { Prisma, type TemplateBlock, type TimeBlock } from "@/generated/prisma/client";
import { fromDbDate, toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import {
  containerOf,
  findOverlaps,
  taskHints,
  validRange,
  workModeForDate,
  type BlockKind,
  type PlanBlock,
  type WeekdayWorkModes,
  type WorkMode,
} from "@/lib/planning";
import type {
  BlockCreateInput,
  BlockUpdateInput,
  ScheduleTaskInput,
  TemplateBlockCreateInput,
  TemplateBlockUpdateInput,
} from "@/lib/validations/planning";
import { completeTaskIn, todayTasks, uncompleteTaskIn, type TaskDto } from "@/server/tasks/service";
import { assertSaved, atVersion } from "@/lib/versions";
import { STARTER_TEMPLATES, blocksFromTemplate } from "./rules";

/**
 * Time-blocked day (PRD §7.20, API §7.8). A day's blocks are copied from its
 * work mode's template the first time the day is opened (FR-PLN-03); edits stay
 * on that day. Every id is looked up with the owner (API §2.2).
 */
const BLOCK_NOT_FOUND = "This block doesn't exist.";
const RESET_FIRST = "You've changed this day's plan. Reset the day first to switch its type.";
const UNSCHEDULED_LIMIT = 20;

type Tx = Prisma.TransactionClient;

export interface BlockDto {
  id: string;
  date: string;
  startMin: number;
  endMin: number;
  title: string;
  kind: BlockKind;
  movable: boolean;
  locked: boolean;
  done: boolean;
  doneAt: string | null;
  source: TimeBlock["source"];
  templateBlockId: string | null;
  taskId: string | null;
  habitId: string | null;
  projectId: string | null;
  notes: string | null;
  task: { id: string; title: string; pillarId: string | null; completed: boolean } | null;
  /** Ids of blocks sharing its time (FR-PLN-04). */
  overlapsWith: string[];
  /** The focus block it sits inside, if any. */
  containerId: string | null;
  /** The version an edit names (API §3.5). */
  updatedAt: string;
}

export interface DayDto {
  date: string;
  workMode: WorkMode;
  /** True once the day's blocks were changed by hand (work-mode change then needs a reset). */
  edited: boolean;
  blocks: BlockDto[];
  unscheduledTasks: TaskDto[];
}

export interface TemplateBlockDto {
  id: string;
  workMode: WorkMode;
  startMin: number;
  endMin: number;
  title: string;
  kind: BlockKind;
  movable: boolean;
  locked: boolean;
  habitId: string | null;
  projectId: string | null;
  updatedAt: string;
}

const BLOCK_INCLUDE = {
  task: { select: { id: true, title: true, pillarId: true, completedAt: true } },
} satisfies Prisma.TimeBlockInclude;
type BlockRow = Prisma.TimeBlockGetPayload<{ include: typeof BLOCK_INCLUDE }>;

export const toPlanBlock = (b: TimeBlock): PlanBlock => ({
  id: b.id,
  startMin: b.startMin,
  endMin: b.endMin,
  kind: b.kind,
  movable: b.movable,
  locked: b.locked,
  done: b.doneAt !== null,
  taskId: b.taskId,
});

function toBlockDtos(rows: BlockRow[]): BlockDto[] {
  const plan = rows.map(toPlanBlock);
  const overlaps = findOverlaps(plan);
  return rows.map((b, i) => ({
    id: b.id,
    date: fromDbDate(b.date),
    startMin: b.startMin,
    endMin: b.endMin,
    title: b.title,
    kind: b.kind,
    movable: b.movable,
    locked: b.locked,
    done: b.doneAt !== null,
    doneAt: b.doneAt?.toISOString() ?? null,
    source: b.source,
    templateBlockId: b.templateBlockId,
    taskId: b.taskId,
    habitId: b.habitId,
    projectId: b.projectId,
    notes: b.notes,
    task: b.task
      ? {
          id: b.task.id,
          title: b.task.title,
          pillarId: b.task.pillarId,
          completed: b.task.completedAt !== null,
        }
      : null,
    overlapsWith: overlaps.get(b.id) ?? [],
    containerId: containerOf(plan[i]!, plan),
    updatedAt: b.updatedAt.toISOString(),
  }));
}

const toTemplateDto = (t: TemplateBlock): TemplateBlockDto => ({
  id: t.id,
  workMode: t.workMode,
  startMin: t.startMin,
  endMin: t.endMin,
  title: t.title,
  kind: t.kind,
  movable: t.movable,
  locked: t.locked,
  habitId: t.habitId,
  projectId: t.projectId,
  updatedAt: t.updatedAt.toISOString(),
});

function invalid(field: string, message: string): never {
  throw new AppError("VALIDATION_FAILED", message, { fields: { [field]: message } });
}

function checkTimes(startMin: number, endMin: number) {
  if (!validRange(startMin, endMin)) invalid("endMin", "End after the start, on the same day.");
}

/** Locked blocks never move, so they can't be movable (DATABASE CHECK). */
function lockFlags(
  locked: boolean | undefined,
  movable: boolean | undefined,
  fallback?: { locked: boolean; movable: boolean },
) {
  const lockedNext = locked ?? fallback?.locked ?? false;
  const movableNext = lockedNext ? false : (movable ?? fallback?.movable ?? true);
  return { locked: lockedNext, movable: movableNext };
}

async function checkLinks(
  db: Tx | typeof prisma,
  userId: string,
  links: { taskId?: string | null; habitId?: string | null; projectId?: string | null },
) {
  const checks: Array<Promise<void>> = [];
  const own = (found: unknown, what: string) => {
    if (!found) throw new AppError("NOT_FOUND", `This ${what} doesn't exist.`);
  };
  if (links.taskId)
    checks.push(
      db.task
        .findFirst({ where: { id: links.taskId, userId }, select: { id: true } })
        .then((r) => own(r, "task")),
    );
  if (links.habitId)
    checks.push(
      db.habit
        .findFirst({ where: { id: links.habitId, userId }, select: { id: true } })
        .then((r) => own(r, "habit")),
    );
  if (links.projectId)
    checks.push(
      db.project
        .findFirst({ where: { id: links.projectId, userId }, select: { id: true } })
        .then((r) => own(r, "project")),
    );
  await Promise.all(checks);
}

// Work modes and templates

export async function weekdayModes(userId: string): Promise<WeekdayWorkModes> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { workModeByWeekday: true },
  });
  return user.workModeByWeekday as WeekdayWorkModes;
}

/** Gives a new user the starter routine for every work mode, once (FR-PLN-02). */
export async function ensureStarterRoutine(userId: string, db: Tx | typeof prisma = prisma) {
  if ((await db.templateBlock.count({ where: { userId } })) > 0) return;
  await db.templateBlock.createMany({
    data: (Object.keys(STARTER_TEMPLATES) as WorkMode[]).flatMap((workMode) =>
      STARTER_TEMPLATES[workMode].map((b) => ({ userId, workMode, ...b })),
    ),
  });
}

export async function listTemplateBlocks(
  userId: string,
  workMode?: WorkMode,
): Promise<TemplateBlockDto[]> {
  await ensureStarterRoutine(userId);
  const rows = await prisma.templateBlock.findMany({
    where: { userId, ...(workMode ? { workMode } : {}) },
    orderBy: [{ workMode: "asc" }, { startMin: "asc" }, { id: "asc" }],
  });
  return rows.map(toTemplateDto);
}

export async function createTemplateBlock(
  userId: string,
  workMode: WorkMode,
  input: TemplateBlockCreateInput,
): Promise<TemplateBlockDto> {
  checkTimes(input.startMin, input.endMin);
  await checkLinks(prisma, userId, input);
  await ensureStarterRoutine(userId);
  const row = await prisma.templateBlock.create({
    data: {
      userId,
      workMode,
      startMin: input.startMin,
      endMin: input.endMin,
      title: input.title,
      kind: input.kind,
      ...lockFlags(input.locked, input.movable),
      habitId: input.habitId ?? null,
      projectId: input.projectId ?? null,
    },
  });
  return toTemplateDto(row);
}

export async function updateTemplateBlock(
  userId: string,
  id: string,
  input: TemplateBlockUpdateInput,
): Promise<TemplateBlockDto> {
  const current = await prisma.templateBlock.findFirst({ where: { id, userId } });
  if (!current) throw new AppError("NOT_FOUND", BLOCK_NOT_FOUND);
  checkTimes(input.startMin ?? current.startMin, input.endMin ?? current.endMin);
  await checkLinks(prisma, userId, input);
  const { locked, movable, expectedUpdatedAt, ...rest } = input;
  const { count } = await prisma.templateBlock.updateMany({
    where: { id, userId, ...atVersion(expectedUpdatedAt) },
    data: { ...rest, ...lockFlags(locked, movable, current) },
  });
  assertSaved(count, expectedUpdatedAt, "routine block");
  return toTemplateDto(await prisma.templateBlock.findUniqueOrThrow({ where: { id } }));
}

/** Days already created keep their copy (FR-PLN-03). */
export async function deleteTemplateBlock(userId: string, id: string): Promise<null> {
  const { count } = await prisma.templateBlock.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", BLOCK_NOT_FOUND);
  return null;
}

// Days

async function entryFor(db: Tx | typeof prisma, userId: string, date: string) {
  const where = { userId_date: { userId, date: toDbDate(date) } };
  try {
    return await db.dailyEntry.upsert({
      where,
      create: { userId, date: toDbDate(date) },
      update: {},
    });
  } catch (err) {
    // Two first opens of the same day raced to create the row.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return db.dailyEntry.findUniqueOrThrow({ where });
    }
    throw err;
  }
}

/** Copies the template into the day. Callers have claimed or reset the day first. */
async function createFromTemplate(tx: Tx, userId: string, date: string, workMode: WorkMode) {
  await ensureStarterRoutine(userId, tx);
  const template = await tx.templateBlock.findMany({ where: { userId, workMode } });
  const drafts = blocksFromTemplate(template);
  if (drafts.length === 0) return;
  await tx.timeBlock.createMany({
    data: drafts.map((d) => ({ userId, date: toDbDate(date), ...d })),
  });
}

/** Creates the day's blocks from its template exactly once, even with parallel requests. */
async function ensureDayCreated(userId: string, date: string): Promise<void> {
  const entry = await entryFor(prisma, userId, date);
  if (entry.planCreatedAt) return;
  const modes = await weekdayModes(userId);
  const workMode = workModeForDate(date, modes, entry.workMode);
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.dailyEntry.updateMany({
      where: { id: entry.id, planCreatedAt: null },
      data: { planCreatedAt: new Date() },
    });
    if (claimed.count === 1) await createFromTemplate(tx, userId, date, workMode);
  });
}

async function dayBlocks(userId: string, date: string): Promise<BlockRow[]> {
  return prisma.timeBlock.findMany({
    where: { userId, date: toDbDate(date) },
    orderBy: [{ startMin: "asc" }, { endMin: "asc" }, { id: "asc" }],
    include: BLOCK_INCLUDE,
  });
}

/** The day's blocks, creating them from the template first if needed. */
export async function prepareDay(userId: string, date: string): Promise<TimeBlock[]> {
  await ensureDayCreated(userId, date);
  return prisma.timeBlock.findMany({
    where: { userId, date: toDbDate(date) },
    orderBy: [{ startMin: "asc" }, { endMin: "asc" }, { id: "asc" }],
  });
}

/** The day plan (API §7.8): creates it from the template once (FR-PLN-03). */
export async function getDay(userId: string, date: string): Promise<DayDto> {
  await ensureDayCreated(userId, date);
  const [entry, rows, modes] = await Promise.all([
    prisma.dailyEntry.findUniqueOrThrow({
      where: { userId_date: { userId, date: toDbDate(date) } },
    }),
    dayBlocks(userId, date),
    weekdayModes(userId),
  ]);
  const scheduled = [...new Set(rows.map((b) => b.taskId).filter((t): t is string => !!t))];
  return {
    date,
    workMode: workModeForDate(date, modes, entry.workMode),
    edited: entry.planEditedAt !== null,
    blocks: toBlockDtos(rows),
    unscheduledTasks: await todayTasks(userId, date, {
      excludeIds: scheduled,
      limit: UNSCHEDULED_LIMIT,
    }),
  };
}

/** Records the first manual change to a day (it then needs a reset to change type). */
async function markEdited(db: Tx | typeof prisma, userId: string, date: Date) {
  await db.dailyEntry.updateMany({
    where: { userId, date, planEditedAt: null },
    data: { planEditedAt: new Date() },
  });
}

/** Switch the day's type (FR-PLN-01). Blocks are re-created only while the day is unedited. */
export async function setWorkMode(
  userId: string,
  date: string,
  workMode: WorkMode,
): Promise<DayDto> {
  const entry = await entryFor(prisma, userId, date);
  if (entry.planEditedAt) throw new AppError("CONFLICT", RESET_FIRST);
  await prisma.$transaction(async (tx) => {
    await tx.dailyEntry.update({ where: { id: entry.id }, data: { workMode } });
    if (entry.planCreatedAt) {
      await tx.timeBlock.deleteMany({ where: { userId, date: toDbDate(date) } });
      await createFromTemplate(tx, userId, date, workMode);
      await tx.dailyEntry.update({ where: { id: entry.id }, data: { planCreatedAt: new Date() } });
    }
  });
  return getDay(userId, date);
}

/** Re-creates the day from its template; every change to that day is dropped. */
export async function resetDay(userId: string, date: string): Promise<DayDto> {
  const entry = await entryFor(prisma, userId, date);
  const workMode = workModeForDate(date, await weekdayModes(userId), entry.workMode);
  await prisma.$transaction(async (tx) => {
    await tx.timeBlock.deleteMany({ where: { userId, date: toDbDate(date) } });
    await createFromTemplate(tx, userId, date, workMode);
    await tx.dailyEntry.update({
      where: { id: entry.id },
      data: { planCreatedAt: new Date(), planEditedAt: null },
    });
  });
  return getDay(userId, date);
}

// Blocks

async function ownedBlock(userId: string, id: string): Promise<TimeBlock> {
  const block = await prisma.timeBlock.findFirst({ where: { id, userId } });
  if (!block) throw new AppError("NOT_FOUND", BLOCK_NOT_FOUND);
  return block;
}

async function blockDto(userId: string, id: string): Promise<BlockDto> {
  const block = await ownedBlock(userId, id);
  const rows = await dayBlocks(userId, fromDbDate(block.date));
  return toBlockDtos(rows).find((b) => b.id === id)!;
}

export async function createBlock(
  userId: string,
  date: string,
  input: BlockCreateInput,
): Promise<BlockDto> {
  checkTimes(input.startMin, input.endMin);
  await checkLinks(prisma, userId, input);
  await ensureDayCreated(userId, date);
  const block = await prisma.$transaction(async (tx) => {
    const created = await tx.timeBlock.create({
      data: {
        userId,
        date: toDbDate(date),
        startMin: input.startMin,
        endMin: input.endMin,
        title: input.title,
        kind: input.kind,
        ...lockFlags(input.locked, input.movable),
        source: "MANUAL",
        taskId: input.taskId ?? null,
        habitId: input.habitId ?? null,
        projectId: input.projectId ?? null,
        notes: input.notes ?? null,
      },
    });
    await markEdited(tx, userId, created.date);
    return created;
  });
  return blockDto(userId, block.id);
}

/**
 * Move, resize or edit (FR-PLN-04). `done` marks it done or open again. An edit form names
 * the version it started from (`expectedUpdatedAt`, API §3.5).
 */
export async function updateBlock(
  userId: string,
  id: string,
  input: BlockUpdateInput,
): Promise<BlockDto> {
  const current = await ownedBlock(userId, id);
  const { done, locked, movable, expectedUpdatedAt, ...rest } = input;
  const moving =
    (input.startMin !== undefined && input.startMin !== current.startMin) ||
    (input.endMin !== undefined && input.endMin !== current.endMin);
  if (moving && current.locked && locked !== false) {
    throw new AppError("CONFLICT", "This block is locked. Unlock it to move it.");
  }
  checkTimes(input.startMin ?? current.startMin, input.endMin ?? current.endMin);
  await checkLinks(prisma, userId, input);
  if (done !== undefined) {
    return setBlockDone(userId, current, done, rest, { locked, movable }, expectedUpdatedAt);
  }
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.timeBlock.updateMany({
      where: { id, userId, ...atVersion(expectedUpdatedAt) },
      data: { ...rest, ...lockFlags(locked, movable, current) },
    });
    assertSaved(count, expectedUpdatedAt, "block");
    await markEdited(tx, userId, current.date);
  });
  return blockDto(userId, id);
}

async function setBlockDone(
  userId: string,
  current: TimeBlock,
  done: boolean,
  rest: Omit<BlockUpdateInput, "done" | "locked" | "movable" | "expectedUpdatedAt">,
  flags: { locked?: boolean; movable?: boolean },
  expectedUpdatedAt?: string,
): Promise<BlockDto> {
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.timeBlock.updateMany({
      where: { id: current.id, userId, ...atVersion(expectedUpdatedAt) },
      data: {
        ...rest,
        ...lockFlags(flags.locked, flags.movable, current),
        doneAt: done ? (current.doneAt ?? now) : null,
      },
    });
    assertSaved(count, expectedUpdatedAt, "block");
    await markEdited(tx, userId, current.date);
    // Finishing either the block or its task finishes both, or neither (FR-PLN-05).
    const taskId = rest.taskId !== undefined ? rest.taskId : current.taskId;
    if (taskId && done) await completeTaskIn(tx, userId, taskId, now);
    else if (taskId) await uncompleteTaskIn(tx, userId, taskId);
  });
  return blockDto(userId, current.id);
}

/** Done (API §7.8); also completes a linked task. */
export async function completeBlock(userId: string, id: string): Promise<BlockDto> {
  const current = await ownedBlock(userId, id);
  return setBlockDone(userId, current, true, {}, {});
}

export async function deleteBlock(userId: string, id: string): Promise<null> {
  const current = await ownedBlock(userId, id);
  await prisma.$transaction(async (tx) => {
    await tx.timeBlock.delete({ where: { id } });
    await markEdited(tx, userId, current.date);
  });
  return null;
}

/**
 * Put a task in a slot (FR-PLN-05): a block linked to the task. Inside a focus
 * block it takes that block's kind and sits within it.
 */
export async function scheduleTask(
  userId: string,
  date: string,
  input: ScheduleTaskInput,
): Promise<BlockDto> {
  checkTimes(input.startMin, input.endMin);
  const task = await prisma.task.findFirst({
    where: { id: input.taskId, userId },
    select: { id: true, title: true, completedAt: true, pillar: { select: { key: true } } },
  });
  if (!task) throw new AppError("NOT_FOUND", "This task doesn't exist.");
  if (task.completedAt) invalid("taskId", "This task is already done.");
  await ensureDayCreated(userId, date);
  const rows = await dayBlocks(userId, date);
  const plan = rows.map(toPlanBlock);
  const ownKind = taskHints(task.title, task.pillar?.key ?? null).kind ?? "FLEX";
  const probe: PlanBlock = {
    id: "__new__",
    startMin: input.startMin,
    endMin: input.endMin,
    kind: ownKind,
    movable: true,
    locked: false,
    done: false,
    taskId: task.id,
  };
  const container = containerOf(probe, plan);
  const kind = container ? (plan.find((b) => b.id === container)?.kind ?? ownKind) : ownKind;
  const block = await prisma.$transaction(async (tx) => {
    const created = await tx.timeBlock.create({
      data: {
        userId,
        date: toDbDate(date),
        startMin: input.startMin,
        endMin: input.endMin,
        title: task.title,
        kind,
        source: "MANUAL",
        taskId: task.id,
      },
    });
    await markEdited(tx, userId, created.date);
    return created;
  });
  return blockDto(userId, block.id);
}
