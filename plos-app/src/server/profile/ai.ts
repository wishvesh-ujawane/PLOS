import "server-only";
import { z } from "zod";
import type { LifeEvent, ProfileSection } from "@/generated/prisma/client";
import { fromDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { sha256Hex } from "@/lib/ids";
import { logger } from "@/lib/logger";
import { buildContext } from "@/server/ai/context";
import { completeJson, isAiConfigured } from "@/server/ai/gateway";
import { DATA_RULES, dataSection, guardAny, guardText } from "@/server/ai/guardrails";
import { AiError } from "@/server/ai/types";
import { computeFacts, type Fact } from "./facts";
import { ensureSections, TITLES } from "./sections";

/**
 * AI-written About me summaries (PRD FR-PRF-03..07). A section is rewritten
 * only when its inputs (facts, memories, life events, the owner's notes)
 * changed since the AI last wrote it, and never when the owner wrote or edited
 * the summary (their edits win, FR-PRF-05). Each rewrite is an AI revision
 * with "what changed and why" (FR-PRF-04). Health and Finance details are
 * included (owner decision), through the gateway with its usual guardrails.
 */
const BATCH = 5;
const MAX_MEMORIES = 12;
const MAX_EVENTS = 10;

export interface SectionInputs {
  sectionId: string;
  title: string;
  pillarKey: string | null;
  facts: string[];
  memories: string[];
  lifeEvents: string[];
  ownerNotes: string | null;
  currentSummary: string | null;
}

/** Pure: the hash of what a summary is written from (the current summary isn't part of it). */
export function inputsHash(i: SectionInputs): string {
  return sha256Hex(JSON.stringify([i.facts, i.memories, i.lifeEvents, i.ownerNotes ?? ""]));
}

/** Pure: whether the AI may (and needs to) rewrite this section now. */
export function needsRewrite(
  section: Pick<ProfileSection, "summaryAuthor" | "aiInputsHash">,
  hash: string,
): boolean {
  if (section.summaryAuthor === "OWNER") return false;
  return section.aiInputsHash !== hash;
}

const outputSchema = z.object({
  sections: z
    .array(
      z.object({
        sectionId: z.string(),
        summary: z.string().trim().min(10).max(700),
        reason: z.string().trim().min(3).max(200),
      }),
    )
    .max(BATCH),
});

const SYSTEM = `You keep the owner's "About me" profile in PLOS, a personal life organiser, up to date.
For each section, write its summary: 2 to 4 sentences, at most 90 words, in the second person ("You work from the office on weekdays."). Plain text.
- Use only the inputs given: facts from their data, what PLOS remembers, life events, and the owner's notes.
- The owner's notes are true and win over anything else; never contradict or drop what they say.
- Describe patterns and priorities; don't give advice, diagnoses or product recommendations.
- reason: one short sentence on what changed since the current summary and why (e.g. "Added the new job from your life events.").
Reply with JSON only: {"sections": [{"sectionId", "summary", "reason"}]}.
${DATA_RULES}`;

const factLines = (facts: Fact[]) => facts.map((f) => f.text);
export const eventLine = (e: LifeEvent) =>
  `${fromDbDate(e.date)}: ${e.title}${e.notes ? ` (${e.notes})` : ""}`;

async function gatherInputs(userId: string, onlyIds?: string[]): Promise<SectionInputs[]> {
  await ensureSections(userId);
  const [sections, facts, memories, events] = await Promise.all([
    prisma.profileSection.findMany({
      where: { userId, ...(onlyIds ? { id: { in: onlyIds } } : {}) },
      include: { pillar: { select: { name: true, key: true } } },
    }),
    computeFacts(userId),
    prisma.aiMemory.findMany({
      where: { userId, status: "ACTIVE" },
      orderBy: [{ pinned: "desc" }, { salience: "desc" }, { updatedAt: "desc" }],
      take: 200,
      select: { content: true, pillarId: true },
    }),
    prisma.lifeEvent.findMany({ where: { userId }, orderBy: [{ date: "desc" }, { id: "asc" }] }),
  ]);
  const generalFacts: Record<string, Fact[]> = {
    BASICS: facts.basics,
    WORK_STYLE: facts.workStyle,
    GOALS: facts.goals,
    PEOPLE: facts.people,
    PATTERNS: facts.patterns,
  };
  return sections.map((s) => {
    const pillarId = s.pillarId;
    const sectionEvents = events.filter((e) =>
      pillarId
        ? e.pillarId === pillarId
        : s.key === "PEOPLE"
          ? e.kind === "FAMILY"
          : s.key === "BASICS",
    );
    return {
      sectionId: s.id,
      title: s.pillar?.name ?? TITLES[s.key] ?? s.key,
      pillarKey: s.pillar?.key ?? null,
      facts: factLines(
        pillarId ? (facts.pillars.get(pillarId) ?? []) : (generalFacts[s.key] ?? []),
      ),
      memories: memories
        .filter((m) => (pillarId ? m.pillarId === pillarId : m.pillarId === null))
        .slice(0, MAX_MEMORIES)
        .map((m) => m.content),
      lifeEvents: sectionEvents.slice(0, MAX_EVENTS).map(eventLine),
      ownerNotes: s.ownerNotes,
      currentSummary: s.summary,
    };
  });
}

function guarded(summary: string, pillarKey: string | null) {
  if (pillarKey === "HEALTH") return guardText(summary, "health");
  if (pillarKey === "FINANCE") return guardText(summary, "finance");
  return guardAny(summary);
}

/**
 * Rewrites the sections whose inputs changed (all, or `sectionIds`). Returns
 * how many were rewritten; AI failures leave the summaries as they are.
 */
export async function refreshProfileAi(
  userId: string,
  options: { sectionIds?: string[] } = {},
  now = new Date(),
): Promise<{ rewritten: number; aiStatus: "OK" | "FALLBACK" }> {
  if (!isAiConfigured("large")) return { rewritten: 0, aiStatus: "FALLBACK" };
  const [inputs, rows] = await Promise.all([
    gatherInputs(userId, options.sectionIds),
    prisma.profileSection.findMany({
      where: { userId, ...(options.sectionIds ? { id: { in: options.sectionIds } } : {}) },
      select: { id: true, version: true, summaryAuthor: true, aiInputsHash: true },
    }),
  ]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const due = inputs.flatMap((i) => {
    const row = byId.get(i.sectionId);
    const hash = inputsHash(i);
    return row && needsRewrite(row, hash) ? [{ inputs: i, hash, row }] : [];
  });
  if (due.length === 0) return { rewritten: 0, aiStatus: "OK" };

  let rewritten = 0;
  try {
    const context = await buildContext(userId, {
      feature: "profile_refresh",
      includeHealth: true,
      now,
    });
    for (let start = 0; start < due.length; start += BATCH) {
      const batch = due.slice(start, start + BATCH);
      const result = await completeJson({
        feature: "profile_refresh",
        size: "large",
        userId,
        schema: outputSchema,
        messages: [
          { role: "system", content: SYSTEM },
          {
            role: "user",
            content: [
              context,
              dataSection("sections", JSON.stringify(batch.map((d) => d.inputs))),
            ].join("\n\n"),
          },
        ],
      });
      for (const out of result.sections) {
        const item = batch.find((d) => d.inputs.sectionId === out.sectionId);
        if (!item) continue;
        const check = guarded(out.summary, item.inputs.pillarKey);
        if (check.replaced) continue;
        rewritten += await applyAiSummary(
          userId,
          item.row,
          out.summary,
          out.reason,
          item.hash,
          now,
        );
      }
    }
    return { rewritten, aiStatus: "OK" };
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    logger.warn("profile_refresh_fallback", { userId, errorCode: error.code });
    return { rewritten, aiStatus: "FALLBACK" };
  }
}

/** Writes the AI summary as a new version, unless the owner changed the section meanwhile. */
async function applyAiSummary(
  userId: string,
  row: { id: string; version: number },
  summary: string,
  reason: string,
  hash: string,
  now: Date,
): Promise<number> {
  const next = row.version + 1;
  return prisma.$transaction(async (tx) => {
    const claimed = await tx.profileSection.updateMany({
      where: {
        id: row.id,
        userId,
        version: row.version,
        OR: [{ summaryAuthor: null }, { summaryAuthor: { not: "OWNER" } }],
      },
      data: {
        summary,
        summaryAuthor: "AI",
        summaryUpdatedAt: now,
        version: next,
        aiInputsHash: hash,
      },
    });
    if (claimed.count !== 1) return 0;
    const section = await tx.profileSection.findUniqueOrThrow({ where: { id: row.id } });
    await tx.profileRevision.create({
      data: {
        userId,
        sectionId: row.id,
        version: next,
        summary,
        ownerNotes: section.ownerNotes,
        author: "AI",
        reason,
      },
    });
    return 1;
  });
}
