import "server-only";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { istDayRange, istMinutes, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { DAY_MINUTES, findOverlaps, type PlanBlock } from "@/lib/planning";
import type { FillInput } from "@/lib/validations/planning";
import { todayTasks } from "@/server/tasks/service";
import { fillDay, placementFits, type FillTask, type PlacementChange } from "./rules";
import { getDay, prepareDay, toPlanBlock, type DayDto } from "./service";

/**
 * Planning proposals (FR-PLN-06, API §7.8): "fill" and "re-plan" propose task
 * placements; nothing changes until the owner applies the ones they tick.
 * Stored as `ai_actions` (type `planning.fill` / `planning.replan`), reviewed
 * inline, so they're kept out of the Approvals inbox.
 */
export const PLANNING_ACTION_PREFIX = "planning.";
const EXPIRED = "This proposal has expired. Fill the day again.";

export type AiStatus = "RULES" | "FALLBACK";

export interface ProposalChange extends PlacementChange {
  blockId: null;
  before: null;
  after: { startMin: number; endMin: number; title: string; kind: PlacementChange["kind"] };
}

export interface ProposalDto {
  proposalId: string | null;
  date: string;
  changes: ProposalChange[];
  /** Tasks that didn't fit anywhere. */
  unplaced: string[];
  aiStatus: AiStatus;
}

const payloadSchema = z.object({
  date: z.string(),
  changes: z.array(
    z.object({
      changeId: z.string(),
      taskId: z.string(),
      title: z.string(),
      startMin: z.number().int(),
      endMin: z.number().int(),
      kind: z.string(),
      containerId: z.string().nullable(),
      reason: z.string(),
    }),
  ),
});

/** Earliest minute a placement may start: now for today, nothing for past days. */
function fromMinute(date: string, now: Date): number {
  const today = todayIst(now);
  if (date < today) return DAY_MINUTES;
  return date === today ? istMinutes(now) : 0;
}

async function fillTasks(
  userId: string,
  date: string,
  scheduled: Set<string>,
  input: FillInput,
): Promise<FillTask[]> {
  if (!input.tasks) {
    const tasks = await todayTasks(userId, date, { excludeIds: [...scheduled] });
    return tasks.map((t) => ({ id: t.id, title: t.title, minutes: t.estimateMin }));
  }
  const ids = [...new Set(input.tasks.map((t) => t.taskId))];
  const rows = await prisma.task.findMany({
    where: { userId, id: { in: ids } },
    select: { id: true, title: true, estimateMin: true, completedAt: true },
  });
  if (rows.length !== ids.length)
    throw new AppError("NOT_FOUND", "Some of these tasks don't exist.");
  const byId = new Map(rows.map((r) => [r.id, r]));
  const seen = new Set<string>();
  return input.tasks.flatMap((t) => {
    const row = byId.get(t.taskId)!;
    if (seen.has(row.id) || row.completedAt || scheduled.has(row.id)) return [];
    seen.add(row.id);
    return [{ id: row.id, title: row.title, minutes: t.minutes ?? row.estimateMin }];
  });
}

async function propose(
  userId: string,
  date: string,
  input: FillInput,
  type: "planning.fill" | "planning.replan",
  now: Date,
): Promise<ProposalDto> {
  const blocks = await prepareDay(userId, date);
  const plan = blocks.map(toPlanBlock);
  if (type === "planning.replan" && findOverlaps(plan).size > 0) {
    throw new AppError("CONFLICT", "Some blocks overlap. Sort them out before re-planning.");
  }
  const scheduled = new Set(blocks.map((b) => b.taskId).filter((t): t is string => !!t));
  const tasks = await fillTasks(userId, date, scheduled, input);
  const result = fillDay(plan, tasks, { fromMin: fromMinute(date, now) });
  const aiStatus: AiStatus = type === "planning.replan" ? "FALLBACK" : "RULES";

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
        reason: aiStatus === "FALLBACK" ? "AI unavailable; rule-based fill" : "Rule-based fill",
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
    changes: result.changes.map((c) => ({
      ...c,
      blockId: null,
      before: null,
      after: { startMin: c.startMin, endMin: c.endMin, title: c.title, kind: c.kind },
    })),
    unplaced: result.unplaced,
    aiStatus,
  };
}

/** Rule-based fill of free time with Today tasks (FR-PLN-06, FR-PLN-10). */
export function fillProposal(userId: string, date: string, input: FillInput, now = new Date()) {
  return propose(userId, date, input, "planning.fill", now);
}

/** AI re-plan; until Phase 10 it's the fill proposal with `aiStatus: "FALLBACK"`. */
export function replanProposal(userId: string, date: string, now = new Date()) {
  return propose(userId, date, {}, "planning.replan", now);
}

/**
 * Applies the ticked changes (FR-PLN-06). Each is re-checked against the day as
 * it is now; stale ones (task done or already placed, time taken) are skipped.
 * An empty selection rejects the proposal.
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
  if (action.status !== "PENDING")
    throw new AppError("CONFLICT", "This proposal was already decided.");
  if (action.expiresAt && action.expiresAt <= now) {
    await prisma.aiAction.updateMany({
      where: { id: action.id, status: "PENDING" },
      data: { status: "EXPIRED", decidedBy: "SYSTEM", decidedAt: now },
    });
    throw new AppError("CONFLICT", EXPIRED);
  }
  const payload = payloadSchema.parse(action.payload);
  const wanted = new Set(changeIds);
  const selected = payload.changes.filter((c) => wanted.has(c.changeId)) as PlacementChange[];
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
    if (selected.length === 0) return;

    const date = toDbDate(payload.date);
    const current = await tx.timeBlock.findMany({ where: { userId, date } });
    const plan: PlanBlock[] = current.map(toPlanBlock);
    const scheduled = new Set(current.map((b) => b.taskId).filter(Boolean));
    const tasks = new Map(
      (
        await tx.task.findMany({
          where: { userId, id: { in: selected.map((c) => c.taskId) }, completedAt: null },
          select: { id: true, title: true },
        })
      ).map((t) => [t.id, t]),
    );
    for (const change of selected) {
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
  });
  return { ...(await getDay(userId, payload.date)), skipped };
}
