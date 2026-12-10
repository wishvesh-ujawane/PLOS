import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { isIsoDate, weekStart } from "@/lib/dates";
import type { PillarKey } from "@/lib/pillars";

/**
 * Life-Board backup → PLOS (PRD FR-ONB-02, API §7.11). Pure: parses the
 * backup the Life-Board page downloads (`lifeboard.v1` state) and maps it.
 * Like the Life-Board's own import, only `areas` is required; anything
 * malformed inside a list is skipped and counted, never guessed. Vision
 * photos aren't imported (owner decision 10 Dec 2026): they're dropped here,
 * so the stored preview never holds image data.
 */
const MAX_TEXT = 5_000;
const MAX_ITEMS = 2_000;
const MAX_JOURNAL_DAYS = 5 * 366;

const str = (max = MAX_TEXT) => z.string().max(max);
const optionalText = str().optional().catch(undefined);

const areaSchema = z.object({
  id: z.string().max(100).optional().catch(undefined),
  name: str(100),
  score: z.number().finite().optional().catch(undefined),
  now: optionalText,
  target: optionalText,
  next: optionalText,
});
const journalSchema = z.object({
  must: optionalText,
  done: z.boolean().optional().catch(undefined),
  did: optionalText,
  off: optionalText,
});
const visionSchema = z.object({
  icon: str(20).optional().catch(undefined),
  title: str(200),
  date: z.string().optional().catch(undefined),
  img: z.unknown().optional(),
});
const projectSchema = z.object({
  name: str(200),
  note: str(2_000).optional().catch(undefined),
  stage: z.string().optional().catch(undefined),
});
const listItemSchema = z.object({
  text: str(2_000),
  date: z.string().optional().catch(undefined),
});
const reviewSchema = z.object({
  date: z.string().refine(isIsoDate),
  areas: z.array(areaSchema).max(50),
});

const backupSchema = z.object({
  focus: optionalText,
  why: optionalText,
  startDate: z.string().optional().catch(undefined),
  areas: z.array(z.unknown()).max(50),
  inbox: z.array(z.unknown()).max(MAX_ITEMS).catch([]),
  parked: z.array(z.unknown()).max(MAX_ITEMS).catch([]),
  journal: z.record(z.string(), z.unknown()).catch({}),
  visions: z.array(z.unknown()).max(200).catch([]),
  projects: z.array(z.unknown()).max(500).catch([]),
  reviews: z.array(z.unknown()).max(MAX_ITEMS).catch([]),
});

/** Life-Board area names (and PLOS pillar names) → pillars (FR-ONB-02). */
const AREA_PILLARS: Record<string, PillarKey> = {
  health: "HEALTH",
  job: "CAREER",
  career: "CAREER",
  work: "CAREER",
  "side income": "BUSINESS",
  business: "BUSINESS",
  finances: "FINANCE",
  finance: "FINANCE",
  money: "FINANCE",
  family: "RELATIONSHIPS",
  relationships: "RELATIONSHIPS",
  learning: "LEARNING",
  mind: "MIND",
  home: "HOME",
};

const PROJECT_STAGES = { focus: "FOCUS", live: "LIVE", parked: "PARKED", idea: "IDEA" } as const;
type ProjectStage = (typeof PROJECT_STAGES)[keyof typeof PROJECT_STAGES];

export interface PillarStatus {
  key: PillarKey;
  score: number | null;
  nowText: string | null;
  targetText: string | null;
  nextText: string | null;
}

export interface LifeBoardPlan {
  pillars: Array<PillarStatus & { areaName: string }>;
  focus: { text: string; why: string | null; startDate: string } | null;
  journal: Array<{
    date: string;
    oneThing: string | null;
    done: boolean;
    did: string | null;
    offTrack: string | null;
  }>;
  visions: Array<{ title: string; icon: string | null; targetDate: string | null }>;
  projects: Array<{ title: string; description: string | null; stage: ProjectStage }>;
  inbox: Array<{ content: string; state: "NEW" | "PARKED"; date: string | null }>;
  /** One per week (the latest check that week); `date` is the day it was done. */
  reviews: Array<{ weekStart: string; date: string; pillars: PillarStatus[] }>;
  skipped: { photos: number; unmatchedAreas: string[]; invalidItems: number };
}

/** Thrown when the file isn't a Life-Board backup; the message names the problem. */
export class LifeBoardFormatError extends Error {}

const clean = (value: string | undefined): string | null => {
  const t = value?.trim();
  return t ? t : null;
};
const scoreOf = (value: number | undefined): number | null =>
  value === undefined ? null : Math.min(10, Math.max(1, Math.round(value)));
const validDate = (value: string | undefined): string | null =>
  value && isIsoDate(value) ? value : null;

export function pillarForArea(name: string): PillarKey | null {
  return AREA_PILLARS[name.trim().toLowerCase().replace(/\s+/g, " ")] ?? null;
}

function parseItems<T>(schema: z.ZodType<T>, items: unknown[], counter: { invalid: number }): T[] {
  const out: T[] = [];
  for (const item of items) {
    const parsed = schema.safeParse(item);
    if (parsed.success) out.push(parsed.data);
    else counter.invalid += 1;
  }
  return out;
}

function mapPillars(areas: z.infer<typeof areaSchema>[]) {
  const keyOfArea = new Map<string, PillarKey>();
  const pillars: LifeBoardPlan["pillars"] = [];
  const unmatchedAreas: string[] = [];
  for (const area of areas) {
    const key = pillarForArea(area.name);
    if (!key || pillars.some((p) => p.key === key)) {
      if (area.name.trim()) unmatchedAreas.push(area.name.trim());
      continue;
    }
    if (area.id) keyOfArea.set(area.id, key);
    pillars.push({
      key,
      areaName: area.name.trim(),
      score: scoreOf(area.score),
      nowText: clean(area.now),
      targetText: clean(area.target),
      nextText: clean(area.next),
    });
  }
  return { pillars, keyOfArea, unmatchedAreas };
}

function mapJournal(journal: Record<string, unknown>, counter: { invalid: number }) {
  const out: LifeBoardPlan["journal"] = [];
  for (const [date, raw] of Object.entries(journal).slice(0, MAX_JOURNAL_DAYS)) {
    const entry = journalSchema.safeParse(raw);
    if (!isIsoDate(date) || !entry.success) {
      counter.invalid += 1;
      continue;
    }
    const oneThing = clean(entry.data.must);
    const did = clean(entry.data.did);
    const offTrack = clean(entry.data.off);
    if (!oneThing && !did && !offTrack) continue;
    out.push({ date, oneThing, done: Boolean(entry.data.done && oneThing), did, offTrack });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function mapReviews(
  items: z.infer<typeof reviewSchema>[],
  keyOfArea: Map<string, PillarKey>,
): LifeBoardPlan["reviews"] {
  const byWeek = new Map<string, LifeBoardPlan["reviews"][number]>();
  for (const r of items) {
    const week = weekStart(r.date);
    const existing = byWeek.get(week);
    if (existing && existing.date >= r.date) continue;
    const pillars: PillarStatus[] = [];
    for (const a of r.areas) {
      const key = (a.id ? keyOfArea.get(a.id) : undefined) ?? pillarForArea(a.name);
      if (!key || pillars.some((p) => p.key === key)) continue;
      pillars.push({
        key,
        score: scoreOf(a.score),
        nowText: clean(a.now),
        targetText: clean(a.target),
        nextText: clean(a.next),
      });
    }
    if (pillars.length > 0) byWeek.set(week, { weekStart: week, date: r.date, pillars });
  }
  return [...byWeek.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

/** Parses a JSON-decoded backup and maps it; throws LifeBoardFormatError if it isn't one. */
export function mapLifeBoard(value: unknown, today: string): LifeBoardPlan {
  const parsed = backupSchema.safeParse(value);
  if (!parsed.success) {
    const hasAreas =
      typeof value === "object" &&
      value !== null &&
      Array.isArray((value as { areas?: unknown }).areas);
    throw new LifeBoardFormatError(
      hasAreas ? "It has more items than a Life-Board backup can hold." : "It has no life areas.",
    );
  }
  const data = parsed.data;
  const counter = { invalid: 0 };
  const { pillars, keyOfArea, unmatchedAreas } = mapPillars(
    parseItems(areaSchema, data.areas, counter),
  );

  const focusText = clean(data.focus);
  const focus = focusText
    ? { text: focusText, why: clean(data.why), startDate: validDate(data.startDate) ?? today }
    : null;

  let photos = 0;
  const visions: LifeBoardPlan["visions"] = [];
  for (const v of parseItems(visionSchema, data.visions, counter)) {
    const title = clean(v.title);
    if (!title) continue;
    if (typeof v.img === "string" && v.img.startsWith("data:image/")) photos += 1;
    visions.push({ title, icon: clean(v.icon), targetDate: validDate(v.date) });
  }

  const projects: LifeBoardPlan["projects"] = [];
  for (const p of parseItems(projectSchema, data.projects, counter)) {
    const title = clean(p.name);
    if (!title) continue;
    const stage = PROJECT_STAGES[(p.stage ?? "") as keyof typeof PROJECT_STAGES] ?? "IDEA";
    projects.push({ title, description: clean(p.note), stage });
  }

  const inbox: LifeBoardPlan["inbox"] = [];
  for (const [list, state] of [
    [data.inbox, "NEW"],
    [data.parked, "PARKED"],
  ] as const) {
    for (const item of parseItems(listItemSchema, list, counter)) {
      const content = clean(item.text);
      if (content) inbox.push({ content, state, date: validDate(item.date) });
    }
  }

  return {
    pillars,
    focus,
    journal: mapJournal(data.journal, counter),
    visions,
    projects,
    inbox,
    reviews: mapReviews(parseItems(reviewSchema, data.reviews, counter), keyOfArea),
    skipped: { photos, unmatchedAreas, invalidItems: counter.invalid },
  };
}

/** Same backup content → same hash (image data is already gone). */
export function lifeBoardHash(plan: LifeBoardPlan): string {
  return createHash("sha256").update(JSON.stringify(plan)).digest("hex");
}

export function planNotices(plan: LifeBoardPlan): string[] {
  const notices: string[] = [];
  const { photos, unmatchedAreas, invalidItems } = plan.skipped;
  if (photos > 0) {
    notices.push(
      `${photos} vision photo${photos === 1 ? " isn't" : "s aren't"} imported. Add ${photos === 1 ? "it" : "them"} again on the Vision board.`,
    );
  }
  if (unmatchedAreas.length > 0) {
    const names = unmatchedAreas.map((n) => `"${n}"`).join(", ");
    notices.push(
      `${names} ${unmatchedAreas.length === 1 ? "doesn't" : "don't"} match a free pillar, so ${unmatchedAreas.length === 1 ? "it is" : "they are"} skipped.`,
    );
  }
  if (invalidItems > 0) {
    notices.push(
      `${invalidItems} item${invalidItems === 1 ? " is" : "s are"} damaged in the file and skipped.`,
    );
  }
  return notices;
}
