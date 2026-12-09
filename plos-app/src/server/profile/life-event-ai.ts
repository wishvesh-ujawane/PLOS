import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { buildContext } from "@/server/ai/context";
import { completeJson, isAiConfigured } from "@/server/ai/gateway";
import { DATA_RULES, dataSection } from "@/server/ai/guardrails";
import { AiError } from "@/server/ai/types";
import { proposeAction } from "@/server/approvals/service";
import { eventLine, refreshProfileAi } from "./ai";
import { ensureSections } from "./sections";
const followUpsSchema = z.object({
  actions: z
    .array(
      z.object({
        type: z.enum(["task.create", "goal.create"]),
        payload: z.record(z.string(), z.unknown()),
        reason: z.string().trim().min(3).max(200),
      }),
    )
    .max(3),
});

const FOLLOW_UP_SYSTEM = `The owner just added a life event in PLOS, a personal life organiser.
Propose at most 3 helpful follow-ups they might want: practical tasks (task.create: {"title", "notes"?, "dueDate"? YYYY-MM-DD, "pillarKey"?}) or goals (goal.create: {"title", "description"?, "pillarKey"?, "horizon"?: "SHORT"|"MEDIUM"|"LONG"}). They all wait for the owner's approval.
Be concrete and kind; no medical or financial product advice. Use an empty list if nothing fits.
Reply with JSON only: {"actions": [{"type", "payload", "reason"}]}.
${DATA_RULES}`;

/**
 * A new life event (FR-PRF-06): rewrite the affected sections, then propose
 * follow-ups. Follow-ups use source LIFE_EVENT, so they always wait in
 * Approvals (risk tier 2).
 */
export async function afterLifeEvent(
  userId: string,
  eventId: string,
  now = new Date(),
): Promise<void> {
  const event = await prisma.lifeEvent.findFirst({ where: { id: eventId, userId } });
  if (!event || !isAiConfigured("large")) return;
  await ensureSections(userId);
  const affected = await prisma.profileSection.findMany({
    where: {
      userId,
      OR: [
        { key: "BASICS" },
        ...(event.pillarId ? [{ pillarId: event.pillarId }] : []),
        ...(event.kind === "FAMILY" ? [{ key: "PEOPLE" as const }] : []),
      ],
    },
    select: { id: true },
  });
  await refreshProfileAi(userId, { sectionIds: affected.map((s) => s.id) }, now);

  try {
    const context = await buildContext(userId, { feature: "profile_refresh", now });
    const result = await completeJson({
      feature: "profile_refresh",
      size: "large",
      userId,
      schema: followUpsSchema,
      messages: [
        { role: "system", content: FOLLOW_UP_SYSTEM },
        {
          role: "user",
          content: [context, dataSection("life_event", eventLine(event))].join("\n\n"),
        },
      ],
    });
    for (const action of result.actions) {
      await proposeAction(userId, {
        type: action.type,
        payload: action.payload,
        reason: action.reason,
        sourceType: "LIFE_EVENT",
        sourceId: event.id,
      }).catch((err: unknown) => {
        // An invalid proposal (bad payload, unknown pillar) is skipped; the others still go.
        if (!(err instanceof AppError)) throw err;
        logger.warn("life_event_follow_up_skipped", {
          userId,
          feature: action.type,
          errorCode: err.code,
        });
      });
    }
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    logger.warn("life_event_follow_ups_fallback", { userId, errorCode: error.code });
  }
}
