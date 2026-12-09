import "server-only";
import { z } from "zod";
import { STAGE_LABELS, nextStage } from "@/lib/businesses";
import { addDays, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { formatMoneyRounded } from "@/lib/money";
import { buildContext } from "@/server/ai/context";
import { completeJson, isAiConfigured } from "@/server/ai/gateway";
import { DATA_RULES, dataSection, violatesFinance, violatesHealth } from "@/server/ai/guardrails";
import { AiError } from "@/server/ai/types";
import { expireSourceProposals, proposeAction, type ApprovalDto } from "@/server/approvals/service";
import { businessTotals } from "@/server/finance/service";
import { kpisWithEntries } from "./kpis";
import { ownedBusiness, pendingSteps } from "./service";

/**
 * AI business coach (PRD FR-BIZ-05, API §7.12 `next-steps`): up to 3 next
 * steps for the current stage, each ≤2 hours and sized to a weeknight or a
 * weekend slot. They wait for the owner to accept (source COACH, tier 2);
 * an accepted step becomes a task linked to the business. Without the AI the
 * next open items of the stage checklist are offered instead.
 */
const MAX_STEPS = 3;
const FALLBACK_MINUTES = 60;
const RECENT_DAYS = 14;
const LIST_LIMIT = 10;

const outputSchema = z.object({
  steps: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        firstStep: z.string().trim().max(300).optional(),
        effortMin: z.number().int().min(5).max(120),
        slot: z.enum(["WEEKNIGHT", "WEEKEND"]),
        reason: z.string().trim().min(3).max(200),
      }),
    )
    .max(MAX_STEPS),
});

const SYSTEM = `You are the owner's business coach in PLOS, a personal life organiser. The owner runs side businesses next to a full-time job.
Propose the next ${MAX_STEPS} steps for the business's current stage: concrete, doable, each at most 120 minutes, and say whether it fits a weeknight (up to about 60 minutes) or a weekend slot. Build on the stage checklist, the KPIs and recent work; don't repeat finished work.
No financial product advice, no medical advice. Plain words.
Reply with JSON only: {"steps": [{"title", "firstStep", "effortMin", "slot": "WEEKNIGHT"|"WEEKEND", "reason"}]}.
${DATA_RULES}`;

interface Step {
  title: string;
  firstStep?: string;
  effortMin: number;
  slot: "WEEKNIGHT" | "WEEKEND";
  reason: string;
}

async function facts(userId: string, businessId: string, now: Date): Promise<string> {
  const today = todayIst(now);
  const business = await ownedBusiness(userId, businessId);
  const [checklist, kpiRows, totals, done, open] = await Promise.all([
    prisma.businessChecklistItem.findMany({
      where: { userId, businessId, stage: business.stage },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    }),
    prisma.businessKpi.findMany({
      where: { userId, businessId, archivedAt: null },
      select: { id: true },
    }),
    businessTotals(userId, addDays(today, -29), today),
    prisma.task.findMany({
      where: {
        userId,
        businessId,
        completedAt: { gte: new Date(now.getTime() - RECENT_DAYS * 86_400_000) },
      },
      orderBy: { completedAt: "desc" },
      take: LIST_LIMIT,
      select: { title: true },
    }),
    prisma.task.findMany({
      where: { userId, businessId, completedAt: null },
      take: LIST_LIMIT,
      select: { title: true },
    }),
  ]);
  const kpis = await kpisWithEntries(
    userId,
    kpiRows.map((k) => k.id),
    today,
  );
  const money = totals.get(businessId);
  const next = nextStage(business.stage);
  return [
    `Business: ${business.name} (${business.type.toLowerCase()}), status ${business.status.toLowerCase()}.`,
    business.pitch ? `Pitch: ${business.pitch}` : "",
    `Stage: ${STAGE_LABELS[business.stage]}${next ? `; next stage ${STAGE_LABELS[next]}` : ""}.`,
    `Stage checklist: ${checklist.map((c) => `${c.doneAt ? "[done]" : "[open]"} ${c.text}`).join("; ") || "empty"}.`,
    ...kpis.map(
      (k) =>
        `KPI ${k.name} (${k.unit}): last weeks ${
          k.entries
            .slice(-4)
            .map((e) => e.value)
            .join(", ") || "none"
        }${k.target !== null ? `, target ${k.target}` : ""}.`,
    ),
    money
      ? `Last 30 days: income ${formatMoneyRounded(money.income)}, expenses ${formatMoneyRounded(money.expenses)}.`
      : "No tagged income or expenses in the last 30 days.",
    `Done in the last ${RECENT_DAYS} days: ${done.map((t) => t.title).join("; ") || "nothing"}.`,
    `Open tasks: ${open.map((t) => t.title).join("; ") || "none"}.`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Rule-based steps: the next open items on the stage checklist. */
async function fallbackSteps(userId: string, businessId: string): Promise<Step[]> {
  const business = await ownedBusiness(userId, businessId);
  const open = await prisma.businessChecklistItem.findMany({
    where: { userId, businessId, stage: business.stage, doneAt: null },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    take: MAX_STEPS,
  });
  return open.map((c) => ({
    title: c.text,
    effortMin: FALLBACK_MINUTES,
    slot: "WEEKNIGHT",
    reason: `Next on your ${STAGE_LABELS[business.stage]} checklist.`,
  }));
}

async function aiSteps(userId: string, businessId: string, now: Date): Promise<Step[]> {
  const [context, data] = await Promise.all([
    buildContext(userId, { feature: "business_coach", pillarKeys: ["BUSINESS"], now }),
    facts(userId, businessId, now),
  ]);
  const result = await completeJson({
    feature: "business_coach",
    size: "large",
    userId,
    schema: outputSchema,
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: [context, dataSection("business", data)].join("\n\n") },
    ],
  });
  // A step that gives product or medical advice is dropped rather than reworded.
  return result.steps.filter((s) => {
    const text = `${s.title} ${s.firstStep ?? ""}`;
    return !violatesFinance(text) && !violatesHealth(text);
  });
}

export async function nextSteps(
  userId: string,
  businessId: string,
  now = new Date(),
): Promise<{ proposals: ApprovalDto[]; aiStatus: "OK" | "FALLBACK" }> {
  await ownedBusiness(userId, businessId);
  let aiStatus: "OK" | "FALLBACK" = "FALLBACK";
  let steps: Step[] = [];
  if (isAiConfigured("large")) {
    try {
      steps = await aiSteps(userId, businessId, now);
      aiStatus = "OK";
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      logger.warn("business_coach_fallback", { userId, errorCode: error.code });
    }
  }
  if (aiStatus === "FALLBACK") steps = await fallbackSteps(userId, businessId);

  await expireSourceProposals(userId, "COACH", businessId, now);
  for (const step of steps.slice(0, MAX_STEPS)) {
    await proposeAction(
      userId,
      {
        type: "business.step",
        payload: {
          businessId,
          title: step.title,
          ...(step.firstStep ? { firstStep: step.firstStep } : {}),
          effortMin: step.effortMin,
          slot: step.slot,
        },
        reason: step.reason,
        sourceType: "COACH",
        sourceId: businessId,
      },
      now,
    ).catch((err: unknown) => {
      if (!(err instanceof AppError)) throw err;
      logger.warn("business_step_skipped", { userId, errorCode: err.code });
    });
  }
  return { proposals: await pendingSteps(userId, businessId), aiStatus };
}
