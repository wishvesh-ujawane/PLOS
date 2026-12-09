import "server-only";
import { z } from "zod";
import { addDays, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { SLEEP_TARGET_HOURS } from "@/lib/health";
import { logger } from "@/lib/logger";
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
import { rangeHealth, type RangeHealth } from "./service";

/**
 * AI health coach (PRD FR-HLT-05, API §7.13 `coach`): up to 3 small habit
 * steps from the last two weeks of logs, health goals and habits. General
 * wellness only (FR-HLT-07): any step touching medicines, doses or a
 * diagnosis is dropped. Steps wait for the owner to accept (source COACH,
 * tier 2); an accepted step becomes a Health habit. Without the AI, simple
 * rules on the same numbers suggest steps.
 */
const MAX_STEPS = 3;
const LOOKBACK_DAYS = 14;
const STEPS_TARGET = 6_000;
const WORKOUT_DAYS_TARGET = 3;

const outputSchema = z.object({
  steps: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        details: z.string().trim().max(300).optional(),
        timesPerWeek: z.number().int().min(1).max(7).optional(),
        minutes: z.number().int().min(5).max(120).optional(),
        reason: z.string().trim().min(3).max(200),
      }),
    )
    .max(MAX_STEPS),
});
type Step = z.infer<typeof outputSchema>["steps"][number];

const SYSTEM = `You are the owner's fitness and wellness coach in PLOS, a personal life organiser.
Propose up to ${MAX_STEPS} small habit-building steps (for example "a 20-minute walk after dinner, 3 times a week") that fit their routine, based on what they actually logged in the last two weeks. Build on what works; keep each step small.
General wellness only: never mention medicines, doses, supplements, diagnoses or symptoms. If something looks worrying, the step is "talk to your doctor".
Reply with JSON only: {"steps": [{"title", "details", "timesPerWeek", "minutes", "reason"}]}.
${DATA_RULES}`;

async function facts(userId: string, h: RangeHealth, today: string): Promise<string> {
  const [habits, goals] = await Promise.all([
    prisma.habit.findMany({
      where: { userId, archivedAt: null, pillar: { key: "HEALTH" } },
      select: { title: true },
      take: 10,
    }),
    prisma.goal.findMany({
      where: { userId, archivedAt: null, completedAt: null, pillar: { key: "HEALTH" } },
      select: { title: true },
      take: 5,
    }),
  ]);
  return [
    `Last ${LOOKBACK_DAYS} days to ${today}: ${h.checkInDays} check-in days, ${h.workoutDays} workout days.`,
    h.sleepAverage !== null ? `Average sleep: ${h.sleepAverage} hours.` : "No sleep logged.",
    h.stepsAverage !== null ? `Average steps: ${Math.round(h.stepsAverage)}.` : "No steps logged.",
    `Current health habits: ${habits.map((x) => x.title).join("; ") || "none"}.`,
    `Health goals: ${goals.map((g) => g.title).join("; ") || "none"}.`,
  ].join("\n");
}

/** Rule-based steps on the same numbers (AI off or failed). */
export function fallbackSteps(h: RangeHealth): Step[] {
  const steps: Step[] = [];
  if (h.checkInDays < 4) {
    steps.push({
      title: "Do the evening check-in",
      details: "Thirty seconds after dinner: sleep, steps, workout, mood.",
      timesPerWeek: 7,
      minutes: 5,
      reason: "A few days of logs let the coach tailor its suggestions.",
    });
  }
  if (h.workoutDays < WORKOUT_DAYS_TARGET) {
    steps.push({
      title: "A 20-minute walk after dinner",
      timesPerWeek: 3,
      minutes: 20,
      reason: `Fewer than ${WORKOUT_DAYS_TARGET} workout days in the last two weeks.`,
    });
  }
  if (h.sleepAverage !== null && h.sleepAverage < SLEEP_TARGET_HOURS) {
    steps.push({
      title: "Start winding down 30 minutes earlier",
      details: "Screens off and lights low before bed on weeknights.",
      timesPerWeek: 5,
      minutes: 30,
      reason: `Sleep has been under ${SLEEP_TARGET_HOURS} hours on average.`,
    });
  }
  if (h.stepsAverage !== null && h.stepsAverage < STEPS_TARGET) {
    steps.push({
      title: "A 10-minute walk after lunch",
      timesPerWeek: 5,
      minutes: 10,
      reason: "A short daily walk adds up.",
    });
  }
  return steps.slice(0, MAX_STEPS);
}

async function aiSteps(userId: string, h: RangeHealth, now: Date): Promise<Step[]> {
  const today = todayIst(now);
  const [context, data] = await Promise.all([
    buildContext(userId, {
      feature: "health_coach",
      includeHealth: true,
      pillarKeys: ["HEALTH"],
      now,
    }),
    facts(userId, h, today),
  ]);
  const result = await completeJson({
    feature: "health_coach",
    size: "small",
    userId,
    schema: outputSchema,
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: [context, dataSection("health", data)].join("\n\n") },
    ],
  });
  return result.steps.filter((s) => {
    const text = `${s.title} ${s.details ?? ""} ${s.reason}`;
    return !violatesHealth(text) && !violatesFinance(text);
  });
}

/** The coach's steps still waiting for a decision. */
export async function pendingHealthSteps(userId: string): Promise<ApprovalDto[]> {
  return (await approvalsForSource(userId, "COACH", null)).filter(
    (a) => a.status === "PENDING" && a.type === "habit.step",
  );
}

export async function coachSteps(
  userId: string,
  now = new Date(),
): Promise<{ proposals: ApprovalDto[]; aiStatus: "OK" | "FALLBACK" }> {
  const today = todayIst(now);
  const h = await rangeHealth(userId, addDays(today, -(LOOKBACK_DAYS - 1)), today);
  let aiStatus: "OK" | "FALLBACK" = "FALLBACK";
  let steps: Step[] = [];
  if (isAiConfigured("small")) {
    try {
      steps = await aiSteps(userId, h, now);
      aiStatus = "OK";
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      logger.warn("health_coach_fallback", { userId, errorCode: error.code });
    }
  }
  if (aiStatus === "FALLBACK") steps = fallbackSteps(h);

  await expireSourceProposals(userId, "COACH", null, now);
  for (const step of steps.slice(0, MAX_STEPS)) {
    const { reason, ...payload } = step;
    await proposeAction(
      userId,
      { type: "habit.step", payload, reason, sourceType: "COACH", sourceId: null },
      now,
    ).catch((err: unknown) => {
      if (!(err instanceof AppError)) throw err;
      logger.warn("habit_step_skipped", { userId, errorCode: err.code });
    });
  }
  return { proposals: await pendingHealthSteps(userId), aiStatus };
}
