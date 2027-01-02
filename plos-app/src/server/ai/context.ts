import "server-only";
import type { PillarKey } from "@/generated/prisma/client";
import { formatDay, formatMinutes, istMinutes, todayIst } from "@/lib/dates";
import { workModeForDate } from "@/lib/planning";
import { getActiveFocus } from "@/server/focus/service";
import { markMemoriesUsed, memoriesForContext } from "@/server/memory/retrieval";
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
 * goes in a marked data section. Over the token budget, room is shared out in
 * a fixed order (`fitToBudget`), so a long About me never pushes out memories.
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
  // The note being sorted is the whole input.
  inbox_sort: 0,
  // The picture is the whole input.
  attachment_read: 0,
};

/** Section title for approved lessons from weekly reviews (F9). */
export const LESSONS_TITLE = "Lessons from past weekly reviews (approved by the owner)";

export interface ContextMemory {
  /** Set for stored memories, so the ones sent can be marked as used. */
  id?: string;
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

export interface ProfileEntry {
  key: string;
  title: string;
  pillarKey: string | null;
  summary: string | null;
  ownerNotes: string | null;
}

export interface ContextParts {
  essentials: string[];
  memories: ContextMemory[];
  sections: ContextSection[];
  /** The About me sections, in page order. */
  profile?: ProfileEntry[];
  /** Pillars the feature or question is about: their About me sections go first. */
  pillarKeys?: readonly string[];
}

/** What fits: the profile is already cut to lines. */
export interface FittedContext {
  essentials: string[];
  memories: ContextMemory[];
  profileLines: string[];
  sections: ContextSection[];
}

const CHARS_PER_TOKEN = 4;

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

const PROFILE_TITLE = "About me (owner's notes are true; summaries were written from data)";

function render(parts: FittedContext): string {
  const blocks = [parts.essentials.join("\n")];
  const list = (title: string, lines: string[]) => {
    if (lines.length > 0) blocks.push([`${title}:`, ...lines.map((l) => `- ${l}`)].join("\n"));
  };
  list(
    "What PLOS remembers",
    parts.memories.map((m) => m.text),
  );
  list(PROFILE_TITLE, parts.profileLines);
  for (const s of parts.sections) list(s.title, s.lines);
  return `${DATA_RULES}\n${dataSection("owner_context", blocks.join("\n\n"))}`;
}

/** Shortens text to `max` characters, at the end of a sentence if one is near enough. */
export function cutText(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, Math.max(0, max - 2));
  const sentences = [...head.matchAll(/[.!?](?=\s|$)/g)];
  const end = (sentences.at(-1)?.index ?? -1) + 1;
  if (end >= head.length / 3) return `${head.slice(0, end)} …`;
  const space = head.lastIndexOf(" ");
  return `${head.slice(0, space > 0 ? space : head.length).trimEnd()}…`;
}

/** Splits `total` over the lengths: short ones get all they need, long ones share the rest. */
export function fairShares(lengths: number[], total: number): number[] {
  const shares = lengths.map(() => 0);
  let left = Math.max(0, total);
  const order = lengths.map((_, i) => i).sort((a, b) => lengths[a]! - lengths[b]!);
  order.forEach((index, done) => {
    const share = Math.min(lengths[index]!, Math.floor(left / (order.length - done)));
    shares[index] = share;
    left -= share;
  });
  return shares;
}

/** The general About me sections every feature can use. */
const CORE_PROFILE = new Set(["BASICS", "WORK_STYLE", "GOALS"]);
/** A profile line shorter than this says too little to be worth its place. */
const MIN_PROFILE_CHARS = 100;
/** "- " and the line break around each line. */
const LINE_OVERHEAD = 3;

/** One section as lines; the owner's notes first when it has to be cut, as they're true. */
function profileEntryLines(entry: ProfileEntry, max = Infinity): string[] {
  const notes = entry.ownerNotes ? `${entry.title} (owner's notes): ${entry.ownerNotes}` : null;
  const summary = entry.summary ? `${entry.title}: ${entry.summary}` : null;
  let left = max;
  const take = (line: string | null) => {
    if (!line || (line.length > left && left < MIN_PROFILE_CHARS)) return null;
    const cut = cutText(line, left);
    left -= cut.length + LINE_OVERHEAD;
    return cut;
  };
  const cutNotes = take(notes);
  const cutSummary = take(summary);
  return [cutSummary, cutNotes].filter((l): l is string => l !== null);
}

const lengthOf = (lines: string[]) => lines.reduce((n, l) => n + l.length + LINE_OVERHEAD, 0);

/**
 * Pure: the About me text in at most `max` characters. The feature's pillars
 * and the core sections share the room first; the others follow in page order
 * while there's space.
 */
export function profileLines(
  profile: ProfileEntry[],
  max: number,
  pillarKeys: readonly string[] = [],
): string[] {
  const entries = profile
    .map((entry) => ({ entry, full: lengthOf(profileEntryLines(entry)) }))
    .filter((e) => e.full > 0);
  const isFirst = (e: ProfileEntry) =>
    e.pillarKey ? pillarKeys.includes(e.pillarKey) : CORE_PROFILE.has(e.key);
  const first = entries.filter((e) => isFirst(e.entry));
  const shares = fairShares(
    first.map((e) => e.full),
    max,
  );
  const kept = new Map(first.map((e, i) => [e.entry, profileEntryLines(e.entry, shares[i])]));
  let left = max - [...kept.values()].reduce((n, lines) => n + lengthOf(lines), 0);
  for (const { entry } of entries.filter((e) => !isFirst(e.entry))) {
    const lines = profileEntryLines(entry, left);
    if (lines.length === 0) break;
    kept.set(entry, lines);
    left -= lengthOf(lines);
  }
  return entries.flatMap((e) => kept.get(e.entry) ?? []);
}

/** Unpinned memories get at most this share of the budget while the profile needs the rest. */
export const MEMORY_SHARE = 0.35;
/** Optional sections can't take the last of the room from the profile. */
const PROFILE_FLOOR = 0.2;

/**
 * Pure: fits the context into `budget` tokens. Room goes to, in order: the
 * essentials and required sections (always kept), pinned memories, the most
 * salient other memories up to `MEMORY_SHARE`, optional sections (the last goes
 * first), then the About me profile, trimmed. Room left over goes back to memories.
 */
export function fitToBudget(parts: ContextParts, budget: number): FittedContext {
  const max = budget * CHARS_PER_TOKEN;
  const ranked = [...parts.memories].sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || b.salience - a.salience,
  );
  const profile = parts.profile ?? [];
  const fitted: FittedContext = {
    essentials: parts.essentials,
    memories: [],
    profileLines: [],
    sections: parts.sections.filter((s) => !s.optional),
  };
  const size = () => render(fitted).length;
  const keepIf = (change: Partial<FittedContext>, limit: number) => {
    const before = { ...fitted };
    Object.assign(fitted, change);
    if (size() <= limit) return true;
    Object.assign(fitted, before);
    return false;
  };
  const addMemory = (m: ContextMemory, limit: number) =>
    keepIf({ memories: [...fitted.memories, m] }, Math.min(limit, max));
  // In order of salience, stopping at the first that doesn't fit.
  const addMemories = (list: ContextMemory[], limit: number) =>
    void list.every((m) => addMemory(m, limit));

  for (const m of ranked) if (m.pinned) addMemory(m, max);
  const others = ranked.filter((m) => !m.pinned);
  addMemories(others, size() + max * MEMORY_SHARE);

  const profileSize = lengthOf(profileLines(profile, Infinity, parts.pillarKeys));
  const reserved = Math.min(profileSize, max * PROFILE_FLOOR);
  const optional = parts.sections.filter((s) => s.optional);
  while (
    optional.length > 0 &&
    !keepIf(
      { sections: parts.sections.filter((s) => !s.optional || optional.includes(s)) },
      max - reserved,
    )
  )
    optional.pop();

  // Shrinks until it really fits: the title and escaped text take room too.
  let room = max - size();
  while (room > 0) {
    const lines = profileLines(profile, room, parts.pillarKeys);
    if (lines.length === 0 || keepIf({ profileLines: lines }, max)) break;
    room -= MIN_PROFILE_CHARS;
  }

  addMemories(others.slice(fitted.memories.filter((m) => !m.pinned).length), max);
  return fitted;
}

/** The final context text, wrapped as data (never instructions). */
export function renderContext(parts: ContextParts, budget: number): string {
  return render(fitToBudget(parts, budget));
}

/** Pure: the About me sections a feature may see; the Health pillar only for health features. */
export function visibleProfile(profile: ProfileEntry[], includeHealth: boolean): ProfileEntry[] {
  return profile.filter((s) => includeHealth || s.pillarKey !== "HEALTH");
}
export interface BuildContextOptions {
  feature: AiFeature;
  /** Health pillar text is included only when the feature needs it (ARCHITECTURE §9.4). */
  includeHealth?: boolean;
  /** Pillars the question is about: their memories are preferred. */
  pillarKeys?: PillarKey[];
  sections?: ContextSection[];
  now?: Date;
  /** Filled with the ids of the memories that went into the text. */
  memoryIds?: string[];
}

async function essentials(
  userId: string,
  includeHealth: boolean,
  now: Date,
): Promise<{ lines: string[]; profile: ProfileEntry[] }> {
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
  return { lines, profile: visibleProfile(profile, includeHealth) };
}

/** Builds the context text for one AI call; the memories in it are marked as used. */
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
  const fitted = fitToBudget(
    {
      essentials: base.lines,
      memories,
      profile: base.profile,
      sections: options.sections ?? [],
      ...(options.pillarKeys ? { pillarKeys: options.pillarKeys } : {}),
    },
    CONTEXT_BUDGET[options.feature],
  );
  const sent = fitted.memories.flatMap((m) => m.id ?? []);
  options.memoryIds?.push(...sent);
  await markMemoriesUsed(userId, sent, now);
  return render(fitted);
}
