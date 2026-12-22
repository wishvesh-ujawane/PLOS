import "server-only";
import { z } from "zod";
import type { PillarKey } from "@/generated/prisma/client";
import { formatMinutes, fromDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { weekdaysLabel } from "@/lib/habits";
import { logger } from "@/lib/logger";
import { MAX_GOAL_CRITERIA } from "@/lib/validations/goal";
import { buildContext } from "@/server/ai/context";
import { completeJson, isAiConfigured } from "@/server/ai/gateway";
import { DATA_RULES, dataSection, violatesFinance, violatesHealth } from "@/server/ai/guardrails";
import { AiError } from "@/server/ai/types";
import {
  approvalsForSource,
  expireSourceProposals,
  proposeAction,
  type ApprovalDto,
} from "@/server/approvals/service";
import { clockToMinutes } from "@/server/planning/routine-rules";
import { getGoal } from "./service";
import { sanitizePlan, type GoalPlanFacts, type PlannedItem, type RawGoalPlan } from "./plan-rules";

/**
 * Goal planner (R2a, Ideas #5, PRD FR-GOL-04): turns a goal into "done when"
 * criteria, repeating tasks, supporting habits and dated milestones. Every
 * item waits in Approvals (source GOAL_PLAN, tier 2) and is accepted on its
 * own. Planning again replaces the goal's undecided proposals. Without the AI
 * a single weekly check-in task is offered.
 */
const LIST_LIMIT = 15;

const outputSchema = z.object({
  criteria: z.array(z.object({ title: z.string().trim().min(1).max(200) })).max(8),
  repeating: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        repeat: z.enum(["DAILY", "WEEKLY"]),
        weekday: z.number().int().min(1).max(7).nullable().optional(),
        estimateMin: z.number().int().min(5).max(240),
        reason: z.string().trim().min(3).max(200),
      }),
    )
    .max(5),
  habits: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        details: z.string().trim().max(300).nullable().optional(),
        daysOfWeek: z.array(z.number().int().min(1).max(7)).max(7),
        time: z.string().nullable().optional(),
        minutes: z.number().int().min(5).max(180).nullable().optional(),
        reason: z.string().trim().min(3).max(200),
      }),
    )
    .max(4),
  milestones: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        dueDate: z.string(),
        estimateMin: z.number().int().min(5).max(720).nullable().optional(),
        reason: z.string().trim().min(3).max(200),
      }),
    )
    .max(8),
});

const SYSTEM = `You are the owner's planning coach in PLOS, a personal life organiser. The owner works full time and has a family.
Turn one goal into a realistic plan the owner can follow:
- criteria: up to 5 checkable "done when" statements (skip ones that already exist).
- repeating: up to 3 recurring tasks that move the goal forward (DAILY, or WEEKLY on a weekday 1 = Monday … 7 = Sunday), each with minutes.
- habits: up to 2 small habits that support the goal, with the days (1–7; empty = every day), a time "HH:MM" that fits the routine, and minutes.
- milestones: up to 5 dated steps (YYYY-MM-DD) worked back from the target date, after today and not after the target date.
Fit the owner's routine and energy; one thing at a time beats rushing. Don't repeat open tasks or existing habits.
No financial product advice, no medical advice or dosing. Plain words.
Reply with JSON only: {"criteria": [{"title"}], "repeating": [{"title", "repeat", "weekday", "estimateMin", "reason"}], "habits": [{"title", "details", "daysOfWeek", "time", "minutes", "reason"}], "milestones": [{"title", "dueDate", "estimateMin", "reason"}]}.
${DATA_RULES}`;

async function goalFacts(userId: string, goalId: string, now: Date): Promise<GoalPlanFacts> {
  const goal = await prisma.goal.findFirst({
    where: { id: goalId, userId },
    include: {
      pillar: { select: { key: true, name: true } },
      criteria: { select: { text: true } },
      tasks: { where: { completedAt: null }, select: { title: true }, take: LIST_LIMIT },
    },
  });
  if (!goal) throw new AppError("NOT_FOUND", "This goal doesn't exist.");
  if (goal.archivedAt || goal.completedAt) {
    throw new AppError(
      "CONFLICT",
      "This goal is finished or archived, so there's nothing to plan.",
    );
  }
  const [habits, { progress }] = await Promise.all([
    prisma.habit.findMany({
      where: { userId, archivedAt: null },
      select: { title: true, daysOfWeek: true, timeMin: true },
      take: LIST_LIMIT,
    }),
    // Linked measures are calculated; the stored value can be old.
    getGoal(userId, goalId),
  ]);
  return {
    goalId: goal.id,
    title: goal.title,
    description: goal.description,
    pillarKey: goal.pillar?.key ?? null,
    pillarName: goal.pillar?.name ?? null,
    horizon: goal.horizon,
    targetDate: goal.targetDate ? fromDbDate(goal.targetDate) : null,
    progress,
    today: todayIst(now),
    criteria: goal.criteria.map((c) => c.text),
    openTasks: goal.tasks.map((t) => t.title),
    habits: habits.map((h) => ({
      title: h.title,
      when: [weekdaysLabel(h.daysOfWeek), h.timeMin !== null ? formatMinutes(h.timeMin) : ""]
        .filter(Boolean)
        .join(" "),
    })),
  };
}

async function routineLines(userId: string): Promise<string[]> {
  const blocks = await prisma.templateBlock.findMany({
    where: { userId },
    orderBy: [{ workMode: "asc" }, { startMin: "asc" }],
    select: { workMode: true, title: true, kind: true, startMin: true, endMin: true },
  });
  return blocks.map(
    (b) =>
      `${b.workMode}: ${formatMinutes(b.startMin)}–${formatMinutes(b.endMin)} ${b.title} (${b.kind.toLowerCase()})`,
  );
}

function factsText(f: GoalPlanFacts, routine: string[]): string {
  return [
    `Today: ${f.today}.`,
    `Goal: ${f.title}${f.pillarName ? ` (pillar ${f.pillarName})` : ""}, horizon ${f.horizon.toLowerCase()}, progress ${f.progress}%.`,
    f.description ? `Details: ${f.description}` : "",
    f.targetDate ? `Target date: ${f.targetDate}.` : "No target date.",
    `Existing "done when" criteria: ${f.criteria.join("; ") || "none"}.`,
    `Open tasks for this goal: ${f.openTasks.join("; ") || "none"}.`,
    `Existing habits: ${f.habits.map((h) => `${h.title}${h.when ? ` (${h.when})` : ""}`).join("; ") || "none"}.`,
    `Routine by day type:\n${routine.join("\n") || "not set"}`,
  ]
    .filter(Boolean)
    .join("\n");
}

async function aiPlan(userId: string, facts: GoalPlanFacts, now: Date): Promise<RawGoalPlan> {
  const [context, routine] = await Promise.all([
    buildContext(userId, {
      feature: "goal_plan",
      pillarKeys: facts.pillarKey ? [facts.pillarKey as PillarKey] : undefined,
      now,
    }),
    routineLines(userId),
  ]);
  const result = await completeJson({
    feature: "goal_plan",
    size: "large",
    userId,
    schema: outputSchema,
    messages: [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: [context, dataSection("goal", factsText(facts, routine))].join("\n\n"),
      },
    ],
  });
  return {
    criteria: result.criteria.map((c) => c.title),
    repeating: result.repeating.map((r) => ({ ...r, weekday: r.weekday ?? null })),
    habits: result.habits.map((h) => ({
      title: h.title,
      details: h.details ?? null,
      daysOfWeek: h.daysOfWeek,
      timeMin: h.time ? clockToMinutes(h.time) : null,
      minutes: h.minutes ?? null,
      reason: h.reason,
    })),
    milestones: result.milestones.map((m) => ({ ...m, estimateMin: m.estimateMin ?? null })),
  };
}

/** Rule-based plan when the AI is off: one weekly check-in on the goal. */
function fallbackPlan(facts: GoalPlanFacts): RawGoalPlan {
  return {
    criteria: [],
    repeating: [
      {
        title: `Check progress on: ${facts.title}`.slice(0, 200),
        repeat: "WEEKLY",
        weekday: 7,
        estimateMin: 15,
        reason: "A short weekly look keeps the goal moving.",
      },
    ],
    habits: [],
    milestones: [],
  };
}

const safe = (text: string) => !violatesFinance(text) && !violatesHealth(text);

function toProposal(item: PlannedItem, goalId: string) {
  return { ...item, sourceType: "GOAL_PLAN" as const, sourceId: goalId };
}

export async function planGoal(
  userId: string,
  goalId: string,
  now = new Date(),
): Promise<{ proposals: ApprovalDto[]; aiStatus: "OK" | "FALLBACK" }> {
  const facts = await goalFacts(userId, goalId, now);
  let aiStatus: "OK" | "FALLBACK" = "FALLBACK";
  let raw: RawGoalPlan | null = null;
  if (isAiConfigured("large")) {
    try {
      raw = await aiPlan(userId, facts, now);
      aiStatus = "OK";
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      logger.warn("goal_plan_fallback", { userId, errorCode: error.code });
    }
  }
  const items = sanitizePlan(raw ?? fallbackPlan(facts), facts, MAX_GOAL_CRITERIA).filter((i) =>
    safe(`${String(i.payload.title)} ${i.reason}`),
  );

  await expireSourceProposals(userId, "GOAL_PLAN", goalId, now);
  for (const item of items) {
    await proposeAction(userId, toProposal(item, goalId), now).catch((err: unknown) => {
      if (!(err instanceof AppError)) throw err;
      logger.warn("goal_plan_item_skipped", { userId, errorCode: err.code });
    });
  }
  const proposals = (await approvalsForSource(userId, "GOAL_PLAN", goalId)).filter(
    (a) => a.status === "PENDING",
  );
  return { proposals, aiStatus };
}

/**
 * After the owner approves an AI-proposed goal, it's planned straight away
 * (owner decision 11 Dec 2026). Failures are logged; the goal stays.
 */
export async function planApprovedGoal(userId: string, goalId: string): Promise<void> {
  try {
    await planGoal(userId, goalId);
  } catch (err) {
    logger.warn("goal_plan_after_approval_failed", {
      userId,
      errorCode: err instanceof AppError ? err.code : "INTERNAL",
    });
  }
}
