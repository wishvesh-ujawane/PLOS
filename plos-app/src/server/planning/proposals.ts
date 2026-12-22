import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { fromDbDate, istDayRange, istMinutes, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import {
  BLOCK_KINDS,
  DAY_MINUTES,
  awakeWindow,
  findOverlaps,
  validRange,
  type BlockKind,
  type PlanBlock,
} from "@/lib/planning";
import type { FillInput } from "@/lib/validations/planning";
import { todayTasks } from "@/server/tasks/service";
import type { ReplanChange } from "./replan";
import { fillDay, placementFits, type FillTask } from "./rules";
import { getDay, prepareDay, toPlanBlock, type DayDto } from "./service";

/**
 * Planning proposals (FR-PLN-06, API §7.8): "fill" (rules) and "re-plan" (AI,
 * ./ai.ts) propose task placements and, for the AI, moves of movable blocks;
 * nothing changes until the owner applies the ones they tick. Stored as
 * `ai_actions` (type `planning.fill` / `planning.replan`), reviewed inline, so
 * they're kept out of the Approvals inbox.
 */
export const PLANNING_ACTION_PREFIX = "planning.";
const EXPIRED = "This proposal has expired. Fill the day again.";

export type AiStatus = "OK" | "RULES" | "FALLBACK";

type Snapshot = { startMin: number; endMin: number; title: string; kind: BlockKind };

export interface ProposalChange {
  type: "place" | "move";
  changeId: string;
  /** The task placed (place), or null (move). */
  taskId: string | null;
  /** The block moved (move), or null (place: a new block). */
  blockId: string | null;
  title: string;
  startMin: number;
  endMin: number;
  kind: BlockKind;
  containerId: string | null;
  reason: string;
  before: Snapshot | null;
  after: Snapshot;
}

export interface ProposalDto {
  proposalId: string | null;
  date: string;
  changes: ProposalChange[];
  /** Tasks that didn't fit anywhere. */
  unplaced: string[];
  aiStatus: AiStatus;
}

const placeSchema = z.object({
  type: z.literal("place").optional(),
  changeId: z.string(),
  taskId: z.string(),
  title: z.string(),
  startMin: z.number().int(),
  endMin: z.number().int(),
  kind: z.enum(BLOCK_KINDS),
  containerId: z.string().nullable(),
  reason: z.string(),
});
type StoredPlace = z.infer<typeof placeSchema>;
const moveSchema = z.object({
  type: z.literal("move"),
  changeId: z.string(),
  blockId: z.string(),
  title: z.string(),
  kind: z.enum(BLOCK_KINDS),
  fromStart: z.number().int(),
  fromEnd: z.number().int(),
  startMin: z.number().int(),
  endMin: z.number().int(),
  reason: z.string(),
});
const payloadSchema = z.object({
  date: z.string(),
  changes: z.array(z.union([moveSchema, placeSchema])),
  /** Kept when it's applied, so the same request again gets the same answer. */
  applied: z.object({ changeIds: z.array(z.string()), skipped: z.array(z.string()) }).optional(),
});

const sameIds = (a: readonly string[], b: readonly string[]) =>
  [...new Set(a)].sort().join() === [...new Set(b)].sort().join();

/** Earliest minute a change may start: now for today, nothing for past days. */
export function fromMinute(date: string, now: Date): number {
  const today = todayIst(now);
  if (date < today) return DAY_MINUTES;
  return date === today ? istMinutes(now) : 0;
}

/** The day's blocks, the owner's waking hours and the tasks a proposal may place (overlaps → 409 for a re-plan). */
export async function proposalInputs(
  userId: string,
  date: string,
  input: FillInput,
  options: { rejectOverlaps: boolean },
) {
  const blocks = await prepareDay(userId, date);
  const plan = blocks.map(toPlanBlock);
  if (options.rejectOverlaps && findOverlaps(plan).size > 0) {
    throw new AppError("CONFLICT", "Some blocks overlap. Sort them out before re-planning.");
  }
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { quietStartMin: true, quietEndMin: true },
  });
  const awake = awakeWindow(plan, { startMin: user.quietStartMin, endMin: user.quietEndMin });
  const scheduled = new Set(blocks.map((b) => b.taskId).filter((t): t is string => !!t));
  const tasks = await fillTasks(userId, date, scheduled, input);
  return { blocks, plan, tasks, awake };
}

async function fillTasks(
  userId: string,
  date: string,
  scheduled: Set<string>,
  input: FillInput,
): Promise<FillTask[]> {
  const pillars = await prisma.pillar.findMany({
    where: { userId },
    select: { id: true, key: true },
  });
  const keyOf = (pillarId: string | null) =>
    (pillarId && pillars.find((p) => p.id === pillarId)?.key) || null;
  if (!input.tasks) {
    const tasks = await todayTasks(userId, date, { excludeIds: [...scheduled] });
    return tasks.map((t) => ({
      id: t.id,
      title: t.title,
      minutes: t.estimateMin,
      pillarKey: keyOf(t.pillarId),
      priority: t.priority,
      dueDate: t.dueDate,
    }));
  }
  const ids = [...new Set(input.tasks.map((t) => t.taskId))];
  const rows = await prisma.task.findMany({
    where: { userId, id: { in: ids } },
    select: {
      id: true,
      title: true,
      estimateMin: true,
      completedAt: true,
      pillarId: true,
      priority: true,
      dueDate: true,
    },
  });
  if (rows.length !== ids.length)
    throw new AppError("NOT_FOUND", "Some of these tasks don't exist.");
  const byId = new Map(rows.map((r) => [r.id, r]));
  const seen = new Set<string>();
  return input.tasks.flatMap((t) => {
    const row = byId.get(t.taskId);
    if (!row || seen.has(row.id) || row.completedAt || scheduled.has(row.id)) return [];
    seen.add(row.id);
    return [
      {
        id: row.id,
        title: row.title,
        minutes: t.minutes ?? row.estimateMin,
        pillarKey: keyOf(row.pillarId),
        priority: row.priority,
        dueDate: row.dueDate ? fromDbDate(row.dueDate) : null,
      },
    ];
  });
}

function toChange(c: ReplanChange): ProposalChange {
  const after = { startMin: c.startMin, endMin: c.endMin, title: c.title, kind: c.kind };
  if (c.type === "move") {
    return {
      type: "move",
      changeId: c.changeId,
      taskId: null,
      blockId: c.blockId,
      title: c.title,
      startMin: c.startMin,
      endMin: c.endMin,
      kind: c.kind,
      containerId: null,
      reason: c.reason,
      before: { startMin: c.fromStart, endMin: c.fromEnd, title: c.title, kind: c.kind },
      after,
    };
  }
  return { ...c, blockId: null, before: null, after };
}

/** Stores a proposal (if it has changes) and returns it for review. */
export async function storeProposal(
  userId: string,
  date: string,
  type: "planning.fill" | "planning.replan",
  result: { changes: ReplanChange[]; unplaced: string[]; aiStatus: AiStatus; reason: string },
  now: Date,
): Promise<ProposalDto> {
  let proposalId: string | null = null;
  if (result.changes.length > 0) {
    const dayEnd = istDayRange(date).end;
    const row = await prisma.aiAction.create({
      data: {
        userId,
        type,
        tier: 2,
        status: "PENDING",
        payload: { date, changes: result.changes } as unknown as Prisma.InputJsonValue,
        reason: result.reason,
        sourceType: "MANUAL",
        targetType: "day",
        targetId: date,
        expiresAt: dayEnd > now ? dayEnd : new Date(now.getTime() + 60 * 60 * 1000),
      },
    });
    proposalId = row.id;
  }
  return {
    proposalId,
    date,
    changes: result.changes.map(toChange),
    unplaced: result.unplaced,
    aiStatus: result.aiStatus,
  };
}

/** Pure wrapper: the rule-based fill as re-plan changes. */
export function ruleFill(
  plan: PlanBlock[],
  tasks: FillTask[],
  fromMin: number,
  awake?: { startMin: number; endMin: number },
) {
  const result = fillDay(plan, tasks, { fromMin, ...(awake ? { awake } : {}) });
  return {
    changes: result.changes.map((c): ReplanChange => ({ ...c, type: "place" })),
    unplaced: result.unplaced,
  };
}

/** Rule-based fill of free time with Today tasks (FR-PLN-06, FR-PLN-10). */
export async function fillProposal(
  userId: string,
  date: string,
  input: FillInput,
  now = new Date(),
): Promise<ProposalDto> {
  const { plan, tasks, awake } = await proposalInputs(userId, date, input, {
    rejectOverlaps: false,
  });
  return storeProposal(
    userId,
    date,
    "planning.fill",
    {
      ...ruleFill(plan, tasks, fromMinute(date, now), awake),
      aiStatus: "RULES",
      reason: "Rule-based fill",
    },
    now,
  );
}

/**
 * Applies the ticked changes (FR-PLN-06). Each is re-checked against the day as
 * it is now: a move only if the block is still where it was, movable and the
 * new time is free; a placement only if the task is still open and unplaced.
 * Stale ones are skipped. An empty selection rejects the proposal. Applying the
 * same selection again (a retry after a lost answer) changes nothing and succeeds.
 */
export async function applyProposal(
  userId: string,
  proposalId: string,
  changeIds: string[],
  now = new Date(),
): Promise<DayDto & { skipped: string[] }> {
  const action = await prisma.aiAction.findFirst({
    where: { id: proposalId, userId, type: { startsWith: PLANNING_ACTION_PREFIX } },
  });
  if (!action) throw new AppError("NOT_FOUND", "This proposal doesn't exist.");
  if (action.status !== "PENDING") {
    const decided = payloadSchema.safeParse(action.payload);
    const applied = decided.success ? decided.data.applied : undefined;
    if (decided.success && applied && sameIds(applied.changeIds, changeIds)) {
      return { ...(await getDay(userId, decided.data.date)), skipped: applied.skipped };
    }
    throw new AppError("CONFLICT", "This proposal was already decided.");
  }
  if (action.expiresAt && action.expiresAt <= now) {
    await prisma.aiAction.updateMany({
      where: { id: action.id, status: "PENDING" },
      data: { status: "EXPIRED", decidedBy: "SYSTEM", decidedAt: now },
    });
    throw new AppError("CONFLICT", EXPIRED);
  }
  const payload = payloadSchema.parse(action.payload);
  const wanted = new Set(changeIds);
  const selected = payload.changes.filter((c) => wanted.has(c.changeId));
  const moves = selected.filter((c) => c.type === "move");
  const places = selected.filter((c): c is StoredPlace => c.type !== "move");
  const skipped: string[] = [];

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.aiAction.updateMany({
      where: { id: action.id, status: "PENDING" },
      data: {
        status: selected.length > 0 ? "APPROVED" : "REJECTED",
        decidedBy: "OWNER",
        decidedAt: now,
      },
    });
    if (claimed.count !== 1) throw new AppError("CONFLICT", "This proposal was already decided.");
    const remember = () =>
      tx.aiAction.update({
        where: { id: action.id },
        data: {
          payload: { ...payload, applied: { changeIds, skipped } } as Prisma.InputJsonValue,
        },
      });
    if (selected.length === 0) {
      await remember();
      return;
    }

    const date = toDbDate(payload.date);
    const current = await tx.timeBlock.findMany({ where: { userId, date } });
    let plan: PlanBlock[] = current.map(toPlanBlock);
    for (const move of moves) {
      const block = current.find((b) => b.id === move.blockId);
      const next = plan.map((p) =>
        p.id === move.blockId ? { ...p, startMin: move.startMin, endMin: move.endMin } : p,
      );
      if (
        !block ||
        block.locked ||
        !block.movable ||
        block.doneAt ||
        block.startMin !== move.fromStart ||
        block.endMin !== move.fromEnd ||
        !validRange(move.startMin, move.endMin) ||
        findOverlaps(next).has(block.id)
      ) {
        skipped.push(move.changeId);
        continue;
      }
      await tx.timeBlock.update({
        where: { id: block.id },
        data: { startMin: move.startMin, endMin: move.endMin },
      });
      plan = next;
    }

    const scheduled = new Set(current.map((b) => b.taskId).filter(Boolean));
    const tasks = new Map(
      (
        await tx.task.findMany({
          where: { userId, id: { in: places.map((c) => c.taskId) }, completedAt: null },
          select: { id: true, title: true },
        })
      ).map((t) => [t.id, t]),
    );
    for (const change of places) {
      const task = tasks.get(change.taskId);
      if (!task || scheduled.has(task.id) || !placementFits(change, plan)) {
        skipped.push(change.changeId);
        continue;
      }
      const block = await tx.timeBlock.create({
        data: {
          userId,
          date,
          startMin: change.startMin,
          endMin: change.endMin,
          title: task.title,
          kind: change.kind,
          source: "AI",
          taskId: task.id,
        },
      });
      plan.push(toPlanBlock(block));
      scheduled.add(task.id);
    }
    await tx.dailyEntry.updateMany({
      where: { userId, date, planEditedAt: null },
      data: { planEditedAt: now },
    });
    await remember();
  });
  return { ...(await getDay(userId, payload.date)), skipped };
}
