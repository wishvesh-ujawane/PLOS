import "server-only";
import type { PillarKey } from "@/generated/prisma/client";
import { formatDay, formatMinutes, istMinutes, todayIst } from "@/lib/dates";
import { workModeForDate } from "@/lib/planning";
import { getActiveFocus } from "@/server/focus/service";
import { memoriesForContext } from "@/server/memory/retrieval";
import { listPillars } from "@/server/pillars/service";
import { listTemplateBlocks, weekdayModes } from "@/server/planning/service";
import { profileForContext } from "@/server/profile/sections";
import { DATA_RULES, dataSection } from "./guardrails";
import type { AiFeature } from "./types";

/**
 * Context builder (PRD §8.1, ARCHITECTURE §9.4). Always: today's date and time
 * (IST), the routine, the 90-day focus, pillar scores and the About me
 * profile; then memories and the feature's own module summaries. Services pass
 * summaries, never raw tables, with money already rounded (`formatMoneyRounded`).
 * Health text is included only for health features. Everything owner-written
 * goes in a marked data section. Over the token budget, the lowest-salience
 * memories go first, then optional sections from the end.
 */
export const CONTEXT_BUDGET: Record<AiFeature, number> = {
  chat: 3_000,
  memory_extract: 800,
  ranking_wording: 1_200,
  morning_brief: 1_200,
  planning_replan: 1_200,
  nudge_reword: 600,
  profile_refresh: 4_000,
  review_draft: 2_000,
  // F9: the reviews themselves are the input; no owner context.
  review_lessons: 0,
  business_coach: 1_500,
  health_coach: 1_200,
  // No context: the imported profile is the whole input.
  profile_import: 0,
  // F1: the Settings check sends one fixed line, no context.
  model_check: 0,
  // R2a: the goal or the routine is the data; the profile says how the owner works.
  goal_plan: 1_500,
  routine_suggest: 1_500,
};

/** Section title for approved lessons from weekly reviews (F9). */
export const LESSONS_TITLE = "Lessons from past weekly reviews (approved by the owner)";

export interface ContextMemory {
  text: string;
  salience: number;
  pinned: boolean;
}

export interface ContextSection {
  title: string;
  lines: string[];
  /** Optional sections are dropped (last first) when the budget is exceeded. */
  optional?: boolean;
}

export interface ContextParts {
  essentials: string[];
  memories: ContextMemory[];
  sections: ContextSection[];
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

function render(parts: ContextParts): string {
  const blocks = [parts.essentials.join("\n")];
  if (parts.memories.length > 0) {
    blocks.push(["What PLOS remembers:", ...parts.memories.map((m) => `- ${m.text}`)].join("\n"));
  }
  for (const s of parts.sections) {
    if (s.lines.length > 0)
      blocks.push([`${s.title}:`, ...s.lines.map((l) => `- ${l}`)].join("\n"));
  }
  return `${DATA_RULES}\n${dataSection("owner_context", blocks.join("\n\n"))}`;
}

/** Pure: trims memories, then optional sections, until the text fits `budget` tokens. */
export function fitToBudget(parts: ContextParts, budget: number): ContextParts {
  const memories = [...parts.memories].sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || b.salience - a.salience,
  );
  let sections = [...parts.sections];
  const fits = () => estimateTokens(render({ ...parts, memories, sections })) <= budget;
  // Pinned memories are dropped only after every unpinned one.
  while (!fits() && memories.length > 0) memories.pop();
  while (!fits()) {
    const index = sections.map((s) => s.optional === true).lastIndexOf(true);
    if (index < 0) break;
    sections = sections.filter((_, i) => i !== index);
  }
  return { essentials: parts.essentials, memories, sections };
}

/** The final context text, wrapped as data (never instructions). */
export function renderContext(parts: ContextParts, budget: number): string {
  return render(fitToBudget(parts, budget));
}

export interface BuildContextOptions {
  feature: AiFeature;
  /** Health pillar text is included only when the feature needs it (ARCHITECTURE §9.4). */
  includeHealth?: boolean;
  /** Pillars the question is about: their memories are preferred. */
  pillarKeys?: PillarKey[];
  sections?: ContextSection[];
  now?: Date;
}

export interface ProfileEntry {
  title: string;
  pillarKey: string | null;
  summary: string | null;
  ownerNotes: string | null;
}

/** Pure: the About me lines; the Health pillar only for health features. */
export function profileSection(profile: ProfileEntry[], includeHealth: boolean): ContextSection {
  const visible = profile.filter((s) => includeHealth || s.pillarKey !== "HEALTH");
  return {
    title: "About me (owner's notes are true; summaries were written from data)",
    lines: visible.flatMap((s) => [
      ...(s.summary ? [`${s.title}: ${s.summary}`] : []),
      ...(s.ownerNotes ? [`${s.title} (owner's notes): ${s.ownerNotes}`] : []),
    ]),
  };
}

async function essentials(
  userId: string,
  includeHealth: boolean,
  now: Date,
): Promise<{ lines: string[]; profile: ContextSection }> {
  const today = todayIst(now);
  const [pillars, focus, modes, profile] = await Promise.all([
    listPillars(userId),
    getActiveFocus(userId),
    weekdayModes(userId),
    profileForContext(userId),
  ]);
  const mode = workModeForDate(today, modes);
  const blocks = await listTemplateBlocks(userId, mode);
  const lines = [
    `Today is ${formatDay(today, { weekday: true })} ${today.slice(0, 4)} (${today}), ${formatMinutes(istMinutes(now))} IST. Usual day type: ${mode}.`,
    blocks.length > 0
      ? `Routine: ${blocks.map((b) => `${formatMinutes(b.startMin)}–${formatMinutes(b.endMin)} ${b.title}`).join("; ")}.`
      : "Routine: not set up yet.",
    focus ? `90-day focus (until ${focus.endDate}): ${focus.text}` : "90-day focus: none set.",
    `Pillars (score out of 10): ${pillars.map((p) => `${p.name} ${p.score ?? "not scored"}`).join(", ")}.`,
  ];
  return { lines, profile: profileSection(profile, includeHealth) };
}

/** Builds the context text for one AI call. */
export async function buildContext(userId: string, options: BuildContextOptions): Promise<string> {
  const now = options.now ?? new Date();
  const includeHealth = options.includeHealth ?? false;
  const [base, memories] = await Promise.all([
    essentials(userId, includeHealth, now),
    memoriesForContext(
      userId,
      { includeHealth, ...(options.pillarKeys ? { pillarKeys: options.pillarKeys } : {}) },
      now,
    ),
  ]);
  return renderContext(
    {
      essentials: base.lines,
      memories,
      sections: [base.profile, ...(options.sections ?? [])],
    },
    CONTEXT_BUDGET[options.feature],
  );
}
