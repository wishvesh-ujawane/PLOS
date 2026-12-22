import "server-only";
import { z } from "zod";
import type { SourceType } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { PILLAR_KEYS } from "@/lib/pillars";
import { MEMORY_KINDS } from "@/lib/validations/memory";
import { completeJson } from "@/server/ai/gateway";
import { DATA_RULES, dataSection } from "@/server/ai/guardrails";
import { AiError } from "@/server/ai/types";
import { consumeRateLimit } from "@/server/auth/rate-limit";
import { prisma } from "@/lib/db";
import { proposeMemories, type ProposeCounts } from "./propose";

/**
 * Memory extraction (ARCHITECTURE §9.6, FR-AIM-02): the small model proposes
 * up to 5 durable memories from one piece of the owner's text; the server
 * decides what happens to them (`propose.ts`). Runs in `after()`; an AI
 * failure just means nothing is learned this time.
 */
const MAX_TEXT = 6_000;
const MAX_KNOWN = 30;
/** Journal autosave fires often: learn from a day's entry at most every 30 minutes. */
const JOURNAL_WINDOW_SECONDS = 30 * 60;
const JOURNAL_MIN_CHARS = 200;

export const extractionSchema = z.object({
  memories: z
    .array(
      z.object({
        kind: z.enum(MEMORY_KINDS),
        pillar: z.enum(PILLAR_KEYS).nullable(),
        content: z.string().trim().min(3).max(300),
        salience: z.number().int().min(1).max(5),
        sensitivity: z.enum(["NORMAL", "PERSONAL", "SENSITIVE"]),
        evidence: z.string().max(300).optional(),
      }),
    )
    .max(5),
});

const SYSTEM = `You help PLOS, a personal life organiser, remember durable things about its owner.
From the owner's text, propose at most 5 memories that will still matter in weeks: facts about the owner, preferences, ongoing context, goals.
Rules:
- One short sentence each, in the third person ("Prefers morning workouts.").
- Skip small talk, one-off tasks, things already known, and anything about other people beyond their name and relationship.
- Never include passwords, account or card numbers, or exact addresses.
- kind: FACT, PREFERENCE, CONTEXT (true for now, may change) or GOAL.
- pillar: one of ${PILLAR_KEYS.join(", ")}, or null.
- salience: 1 (minor) to 5 (central to who they are).
- sensitivity: SENSITIVE for health or money, PERSONAL for family, friends or private life, otherwise NORMAL.
- evidence: the few words from the text that support it.
Reply with JSON only: {"memories": [...]}. Use an empty list when nothing is worth remembering.
${DATA_RULES}`;

export async function extractMemories(
  userId: string,
  input: { sourceType: SourceType; sourceId: string | null; label: string; text: string },
  now = new Date(),
): Promise<ProposeCounts | null> {
  const text = input.text.trim().slice(0, MAX_TEXT);
  if (!text) return null;
  const known = await prisma.aiMemory.findMany({
    where: { userId, status: { in: ["ACTIVE", "REJECTED"] } },
    orderBy: [{ salience: "desc" }, { updatedAt: "desc" }],
    take: MAX_KNOWN,
    select: { content: true },
  });
  try {
    const result = await completeJson({
      feature: "memory_extract",
      size: "small",
      userId,
      schema: extractionSchema,
      messages: [
        { role: "system", content: SYSTEM },
        {
          role: "user",
          content: [
            dataSection("already_known", known.map((k) => `- ${k.content}`).join("\n") || "(none)"),
            dataSection(input.label, text),
          ].join("\n\n"),
        },
      ],
    });
    return await proposeMemories(
      userId,
      result.memories.map((m) => ({
        kind: m.kind,
        pillarKey: m.pillar,
        content: m.content,
        salience: m.salience,
        sensitivity: m.sensitivity,
      })),
      { type: input.sourceType, id: input.sourceId },
      now,
    );
  } catch (error) {
    if (error instanceof AiError) return null;
    throw error;
  }
}

/** Journal saves (FR-AIM-02): only with "Let AI learn from journal" on, throttled per entry. */
export async function learnFromJournal(
  userId: string,
  journal: { id: string; text: string },
  now = new Date(),
): Promise<void> {
  if (journal.text.trim().length < JOURNAL_MIN_CHARS) return;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { aiLearnFromJournal: true },
  });
  if (!user?.aiLearnFromJournal) return;
  try {
    await consumeRateLimit(
      {
        key: `memory_extract:journal:${journal.id}`,
        limit: 1,
        windowSeconds: JOURNAL_WINDOW_SECONDS,
      },
      now,
    );
  } catch (error) {
    if (error instanceof AppError && error.code === "RATE_LIMITED") return;
    throw error;
  }
  const counts = await extractMemories(
    userId,
    { sourceType: "JOURNAL", sourceId: journal.id, label: "journal_entry", text: journal.text },
    now,
  );
  if (counts)
    logger.info("memory_extracted", {
      userId,
      feature: "memory_extract",
      count: counts.created + counts.pending,
    });
}
