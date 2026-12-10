import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { isIsoDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { PILLAR_KEYS, type PillarKey } from "@/lib/pillars";
import type { ProfileImportInput, RoutineSuggestion } from "@/lib/validations/onboarding";
import { completeJson, isAiConfigured } from "@/server/ai/gateway";
import { DATA_RULES, dataSection } from "@/server/ai/guardrails";
import { AiError } from "@/server/ai/types";
import {
  approvalsForSource,
  expireSourceProposals,
  memoryApprovalsForSource,
  proposeAction,
  type ApprovalDto,
} from "@/server/approvals/service";
import { proposeMemories } from "@/server/memory/propose";

/**
 * Profile import (PRD FR-ONB-03, API §7.19): the AI reads a profile markdown
 * file and proposes memories, people, key dates and goals. Everything waits
 * in Approvals, memories included. Routine times are only returned so the
 * wizard can pre-fill its Routine step: the owner saves them (changing
 * settings is never an AI action, PRD §8.4; owner decision 10 Dec 2026).
 */
const MAX = { memories: 20, people: 20, keyDates: 20, goals: 10 } as const;
const AI_PAUSED =
  "AI is paused, so the profile can't be read now. Try again later or skip this step.";

// A long profile is the normal case: room for up to the MAX lists, as JSON.
const MAX_OUTPUT_TOKENS = 6_000;

const hhmm = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().replace(/^(\d):/, "0$1:") : v),
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
);
/** An optional field the model got wrong becomes null instead of failing the whole reply. */
const optional = <T extends z.ZodType>(schema: T) => schema.nullable().optional().catch(null);
/** Keeps the valid items, up to `max`: one bad or extra item doesn't fail the import. */
const listOf = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(z.unknown())
    .default([])
    .catch([])
    .transform((rows) =>
      rows
        .flatMap((row) => {
          const parsed = item.safeParse(row);
          return parsed.success ? [parsed.data as z.output<T>] : [];
        })
        .slice(0, max),
    );
const slot = z.object({ start: hhmm, end: hhmm });

export const profileOutputSchema = z.object({
  memories: listOf(
    z.object({
      kind: z.enum(["FACT", "PREFERENCE", "CONTEXT", "GOAL"]),
      pillar: optional(z.string()),
      content: z.string().trim().min(3).max(300),
      salience: optional(z.number().int().min(1).max(5)),
    }),
    MAX.memories,
  ),
  people: listOf(
    z.object({
      name: z.string().trim().min(1).max(100),
      relationship: optional(z.string().trim().max(60)),
      city: optional(z.string().trim().max(60)),
      notes: optional(z.string().trim().max(1000)),
    }),
    MAX.people,
  ),
  keyDates: listOf(
    z.object({
      title: z.string().trim().min(1).max(120),
      date: z.string().refine(isIsoDate),
      repeatsYearly: optional(z.boolean()),
      personName: optional(z.string().trim().min(1).max(100)),
    }),
    MAX.keyDates,
  ),
  goals: listOf(
    z.object({
      title: z.string().trim().min(1).max(200),
      description: optional(z.string().trim().max(2000)),
      pillar: optional(z.string()),
      targetDate: optional(z.string().refine(isIsoDate)),
    }),
    MAX.goals,
  ),
  routine: optional(
    z.object({
      wake: optional(hhmm),
      workStart: optional(hhmm),
      workEnd: optional(hhmm),
      sideProjectWeekday: optional(slot),
      sideProjectWeekend: optional(slot),
      quietStart: optional(hhmm),
      quietEnd: optional(hhmm),
    }),
  ),
});
type Output = z.infer<typeof profileOutputSchema>;

const system = (
  today: string,
) => `You read the owner's personal profile (a markdown file they wrote about themselves) for PLOS, their personal life organiser. Today is ${today}.
Extract only what the text states:
- memories: durable facts and preferences about the owner (kind FACT, PREFERENCE, CONTEXT or GOAL; pillar one of ${PILLAR_KEYS.join(", ")} or null; one short sentence each; salience 1-5).
- people: people in their life (name, relationship, city, notes).
- keyDates: birthdays, anniversaries and other yearly dates (title, date YYYY-MM-DD; use year 2000 when the year isn't given; personName when it belongs to someone in people).
- goals: goals they want to reach (title, pillar, targetDate YYYY-MM-DD or null).
- routine: wake time, work start/end, side-project slots (weekday, weekend) and quiet hours, as HH:MM in 24 hours; null when not stated.
List at most ${MAX.memories} memories, ${MAX.people} people, ${MAX.keyDates} key dates and ${MAX.goals} goals, most important first. Keep notes and descriptions to one short sentence.
Never invent anything. Leave out passwords, account numbers and ID numbers.
Reply with JSON only: {"memories": [], "people": [], "keyDates": [], "goals": [], "routine": {}}.
${DATA_RULES}`;

const pillarOf = (value: string | null | undefined): PillarKey | undefined =>
  value && (PILLAR_KEYS as readonly string[]).includes(value) ? (value as PillarKey) : undefined;
const minutes = (value: string | null | undefined): number | undefined => {
  if (!value) return undefined;
  const [h, m] = value.split(":").map(Number);
  return h! * 60 + m!;
};
const slotOf = (s: z.infer<typeof slot> | null | undefined) => {
  if (!s) return undefined;
  const startMin = minutes(s.start)!;
  const endMin = minutes(s.end)!;
  return startMin < endMin ? { startMin, endMin } : undefined;
};
/** Drops `null`s: action payloads take optional fields only. */
const defined = <T extends Record<string, unknown>>(value: T) =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== null && v !== undefined));

export function routineFrom(routine: Output["routine"]): RoutineSuggestion | null {
  if (!routine) return null;
  const suggestion = defined({
    wakeMin: minutes(routine.wake),
    workStartMin: minutes(routine.workStart),
    workEndMin: minutes(routine.workEnd),
    sideProjectWeekday: slotOf(routine.sideProjectWeekday),
    sideProjectWeekend: slotOf(routine.sideProjectWeekend),
    quietStartMin: minutes(routine.quietStart),
    quietEndMin: minutes(routine.quietEnd),
  }) as RoutineSuggestion;
  return Object.keys(suggestion).length > 0 ? suggestion : null;
}

async function readProfile(userId: string, markdown: string, now: Date): Promise<Output> {
  if (!isAiConfigured("large")) throw new AppError("AI_UNAVAILABLE", AI_PAUSED);
  try {
    return await completeJson({
      feature: "profile_import",
      size: "large",
      userId,
      schema: profileOutputSchema,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      messages: [
        { role: "system", content: system(todayIst(now)) },
        { role: "user", content: dataSection("profile", markdown) },
      ],
    });
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    logger.warn("profile_import_failed", { userId, errorCode: error.code });
    throw new AppError(error.code, AI_PAUSED);
  }
}

/** Removes what PLOS already has, so importing the same profile again adds no copies. */
async function withoutKnown(userId: string, out: Output): Promise<Output> {
  const [people, keyDates, goals] = await Promise.all([
    prisma.person.findMany({ where: { userId, archivedAt: null }, select: { name: true } }),
    prisma.keyDate.findMany({ where: { userId }, select: { title: true } }),
    prisma.goal.findMany({ where: { userId, archivedAt: null }, select: { title: true } }),
  ]);
  const known = (rows: Array<{ name?: string; title?: string }>) =>
    new Set(rows.map((r) => (r.name ?? r.title ?? "").trim().toLowerCase()));
  const names = known(people);
  const dates = known(keyDates);
  const titles = known(goals);
  return {
    ...out,
    people: out.people.filter((p) => !names.has(p.name.toLowerCase())),
    keyDates: out.keyDates.filter((k) => !dates.has(k.title.toLowerCase())),
    goals: out.goals.filter((g) => !titles.has(g.title.toLowerCase())),
  };
}

async function propose(userId: string, out: Output, batchId: string, now: Date): Promise<void> {
  const source = { sourceType: "PROFILE_IMPORT" as const, sourceId: batchId };
  const actions = [
    ...out.people.map((p) => ({
      type: "person.create",
      payload: defined({
        name: p.name,
        relationship: p.relationship,
        city: p.city,
        notes: p.notes,
      }),
    })),
    ...out.keyDates.map((k) => ({
      type: "key_date.create",
      payload: defined({
        title: k.title,
        date: k.date,
        repeatsYearly: k.repeatsYearly ?? true,
        personName: k.personName,
      }),
    })),
    ...out.goals.map((g) => ({
      type: "goal.create",
      payload: defined({
        title: g.title,
        description: g.description,
        pillarKey: pillarOf(g.pillar),
        targetDate: g.targetDate,
      }),
    })),
  ];
  for (const action of actions) {
    await proposeAction(
      userId,
      { ...action, reason: "From your imported profile.", ...source },
      now,
    ).catch((err: unknown) => {
      if (!(err instanceof AppError)) throw err;
      logger.warn("profile_proposal_skipped", { userId, errorCode: err.code });
    });
  }
  await proposeMemories(
    userId,
    out.memories.map((m) => ({
      kind: m.kind,
      pillarKey: pillarOf(m.pillar) ?? null,
      content: m.content,
      salience: m.salience ?? 3,
      sensitivity: "NORMAL" as const,
    })),
    { type: "PROFILE_IMPORT", id: batchId },
    now,
    { allPending: true },
  );
}

export async function importProfile(
  userId: string,
  input: ProfileImportInput,
  now = new Date(),
): Promise<{ proposals: ApprovalDto[]; routine: RoutineSuggestion | null; aiStatus: "OK" }> {
  const out = await withoutKnown(userId, await readProfile(userId, input.markdown, now));
  const earlier = await prisma.importBatch.findMany({
    where: { userId, source: "PROFILE_MD" },
    select: { id: true },
  });
  // A newer import replaces the earlier import's undecided proposals.
  for (const b of earlier) await expireSourceProposals(userId, "PROFILE_IMPORT", b.id, now);
  const batch = await prisma.importBatch.create({
    data: {
      userId,
      source: "PROFILE_MD",
      formatVersion: "markdown",
      contentHash: createHash("sha256").update(input.markdown).digest("hex"),
      status: "APPLIED",
      appliedAt: now,
    },
  });
  await propose(userId, out, batch.id, now);
  const proposals = [
    ...(await approvalsForSource(userId, "PROFILE_IMPORT", batch.id)).filter(
      (a) => a.status === "PENDING",
    ),
    ...(await memoryApprovalsForSource(userId, "PROFILE_IMPORT", batch.id, now)),
  ];
  await prisma.importBatch.update({
    where: { id: batch.id },
    data: { rowCount: proposals.length, newCount: proposals.length },
  });
  return { proposals, routine: routineFrom(out.routine), aiStatus: "OK" };
}
