import { diffDays } from "@/lib/dates";
import { explain, type WhyLine } from "./why";

/**
 * Next-best-action ranking (PRD §8.3). Pure: the gatherer loads candidates
 * from the modules and this scores them.
 *
 *   score = urgency × importance × pillar neglect × time fit ÷ effort
 *
 * Do now gets the top 3 and Today the next 5. Reasons and first steps come
 * from rules; Phase 10 lets the AI reword them.
 */
export const DO_NOW_LIMIT = 3;
export const TODAY_LIMIT = 5;
const NOT_RELEVANT_FACTOR = 0.3;
const SIMILAR_FACTOR = 0.7;
const DEFAULT_EFFORT_MIN = 30;

export type CandidateKind = "TASK" | "GOAL_GAP" | "KEY_DATE" | "NUDGE";
export type Priority = "P1" | "P2" | "P3" | "P4";

export interface Candidate {
  /** Stable key, e.g. `task:<id>`; ranking feedback refers to it. */
  key: string;
  kind: CandidateKind;
  refId: string;
  title: string;
  pillarKey: string | null;
  /** The entity it's about, so a nudge doesn't repeat a task or goal already listed. */
  entity?: { type: string; id: string } | null;
  dueDate?: string | null;
  plannedFor?: string | null;
  priority?: Priority;
  goalLinked?: boolean;
  goalStatus?: "AT_RISK" | "OFF_TRACK";
  /** Key dates: days until the next occurrence. */
  daysAway?: number;
  severity?: "INFO" | "WARN" | "ALERT";
  effortMin?: number | null;
  firstSubtask?: string | null;
  /** Nudges: their body, used as the first step. */
  hint?: string | null;
  linkUrl?: string | null;
}

export interface FeedbackRow {
  candidateKey: string;
  kind: "SNOOZE" | "NOT_RELEVANT";
  untilDate: string;
}

export interface RankContext {
  today: string;
  /** Pillars with a low score or no activity for 7+ days (PRD §8.3). */
  neglected: ReadonlySet<string>;
  /** Length of the current or next free slot today, if the day is planned. */
  nextFreeMinutes: number | null;
  feedback: readonly FeedbackRow[];
}

export interface RankedItem {
  candidateKey: string;
  kind: CandidateKind;
  refId: string;
  title: string;
  pillarKey: string | null;
  score: number;
  reason: string;
  firstStep: string;
  effortMin: number;
  reasonSource: "RULE" | "AI";
  /** The rule's reason the AI wording was written for (set when `reasonSource` is AI). */
  ruleReason?: string | undefined;
  dueDate: string | null;
  linkUrl: string | null;
  /** "Why am I seeing this?" (PRD principle 4, F8): the factors behind the score. */
  why: WhyLine[];
}

export interface Ranking {
  doNow: RankedItem[];
  today: RankedItem[];
}

const PRIORITY_WEIGHT: Record<Priority, number> = { P1: 2, P2: 1.5, P3: 1, P4: 0.7 };
const SEVERITY_WEIGHT = { INFO: 1, WARN: 1.3, ALERT: 1.8 } as const;

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function urgency(c: Candidate, today: string): number {
  if (c.kind === "KEY_DATE") {
    const d = c.daysAway ?? 30;
    return d <= 1 ? 2.5 : d <= 7 ? 1.8 : 1.2;
  }
  if (c.kind === "GOAL_GAP") return c.goalStatus === "OFF_TRACK" ? 1.6 : 1.3;
  if (c.dueDate) {
    const d = diffDays(today, c.dueDate);
    if (d < 0) return 3 + Math.min(-d, 7) * 0.1;
    if (d === 0) return 2.5;
    if (d === 1) return 1.8;
    if (d <= 7) return 1.3;
  }
  if (c.plannedFor === today) return 1.5;
  return 1;
}

export function importance(c: Candidate): number {
  switch (c.kind) {
    case "TASK":
      return PRIORITY_WEIGHT[c.priority ?? "P3"] + (c.goalLinked ? 0.3 : 0);
    case "GOAL_GAP":
      return c.goalStatus === "OFF_TRACK" ? 1.8 : 1.4;
    case "KEY_DATE":
      return 1.5;
    case "NUDGE":
      return SEVERITY_WEIGHT[c.severity ?? "INFO"];
  }
}

const effortOf = (c: Candidate) =>
  c.effortMin && c.effortMin > 0 ? c.effortMin : DEFAULT_EFFORT_MIN;

/** Effort divisor: 30 minutes = 1, clamped to 0.75–4 so quick items get only a small boost and long tasks still surface. */
export function effortFactor(minutes: number): number {
  return Math.min(4, Math.max(0.75, minutes / DEFAULT_EFFORT_MIN));
}

/** A short rule-based reason (under 15 words). */
export function ruleReason(c: Candidate, today: string): string {
  switch (c.kind) {
    case "TASK": {
      const parts: string[] = [];
      if (c.dueDate) {
        const d = diffDays(today, c.dueDate);
        if (d < 0) parts.push(`Overdue by ${plural(-d, "day")}`);
        else if (d === 0) parts.push("Due today");
        else if (d === 1) parts.push("Due tomorrow");
        else if (d <= 7) parts.push(`Due in ${d} days`);
      } else if (c.plannedFor === today) parts.push("Planned for today");
      if (c.priority === "P1" || c.priority === "P2") parts.push(`${c.priority} priority`);
      if (c.goalLinked) parts.push("moves a goal");
      return parts.length > 0 ? parts.join(" · ") : "On your list";
    }
    case "GOAL_GAP":
      return c.goalStatus === "OFF_TRACK" ? "Goal is off track" : "Goal is falling behind";
    case "KEY_DATE": {
      const d = c.daysAway ?? 0;
      return d === 0 ? "It's today" : d === 1 ? "It's tomorrow" : `Coming up in ${d} days`;
    }
    case "NUDGE":
      return c.severity === "ALERT" ? "Needs attention" : "Worth a look";
  }
}

export function ruleFirstStep(c: Candidate): string {
  switch (c.kind) {
    case "TASK":
      return c.firstSubtask ? `Start with: ${c.firstSubtask}` : "Spend the first 10 minutes on it";
    case "GOAL_GAP":
      return "Pick one next step for this goal";
    case "KEY_DATE":
      return "Plan a gift, a call or a visit";
    case "NUDGE":
      return c.hint?.trim() || "Open it and decide what to do";
  }
}

/** Drops snoozed candidates and nudges that repeat an entity already listed. */
function eligible(candidates: readonly Candidate[], ctx: RankContext): Candidate[] {
  const snoozed = new Set(
    ctx.feedback
      .filter((f) => f.kind === "SNOOZE" && ctx.today < f.untilDate)
      .map((f) => f.candidateKey),
  );
  const entities = new Set(
    candidates
      .filter((c) => c.kind !== "NUDGE")
      .map(
        (c) =>
          `${c.kind === "TASK" ? "task" : c.kind === "GOAL_GAP" ? "goal" : "key_date"}:${c.refId}`,
      ),
  );
  return candidates.filter((c) => {
    if (snoozed.has(c.key)) return false;
    if (c.kind === "NUDGE" && c.entity && entities.has(`${c.entity.type}:${c.entity.id}`))
      return false;
    return true;
  });
}

export function rank(candidates: readonly Candidate[], ctx: RankContext): Ranking {
  const pool = eligible(candidates, ctx);
  const activeNotRelevant = ctx.feedback.filter(
    (f) => f.kind === "NOT_RELEVANT" && ctx.today < f.untilDate,
  );
  const notRelevant = new Set(activeNotRelevant.map((f) => f.candidateKey));
  // "Similar" = same kind in the same pillar as an item marked not relevant.
  const byKey = new Map(candidates.map((c) => [c.key, c]));
  const similar = new Set(
    activeNotRelevant
      .map((f) => byKey.get(f.candidateKey))
      .filter((c): c is Candidate => !!c)
      .map((c) => `${c.kind}|${c.pillarKey ?? ""}`),
  );

  const scored = pool.map((c) => {
    const effortMin = effortOf(c);
    let score =
      (urgency(c, ctx.today) *
        importance(c) *
        (c.pillarKey && ctx.neglected.has(c.pillarKey) ? 1.3 : 1) *
        (ctx.nextFreeMinutes !== null && effortMin <= ctx.nextFreeMinutes ? 1.2 : 1)) /
      effortFactor(effortMin);
    const isNotRelevant = notRelevant.has(c.key);
    const isSimilar = !isNotRelevant && similar.has(`${c.kind}|${c.pillarKey ?? ""}`);
    if (isNotRelevant) score *= NOT_RELEVANT_FACTOR;
    else if (isSimilar) score *= SIMILAR_FACTOR;
    return {
      candidateKey: c.key,
      kind: c.kind,
      refId: c.refId,
      title: c.title,
      pillarKey: c.pillarKey,
      score: Math.round(score * 1000) / 1000,
      reason: ruleReason(c, ctx.today),
      firstStep: ruleFirstStep(c),
      effortMin,
      reasonSource: "RULE" as const,
      dueDate: c.dueDate ?? null,
      linkUrl: c.linkUrl ?? null,
      why: explain(c, ctx, {
        urgency: urgency(c, ctx.today),
        importance: importance(c),
        effortFactor: effortFactor(effortMin),
        effortMin,
        notRelevant: isNotRelevant,
        similar: isSimilar,
      }),
    };
  });

  scored.sort((a, b) => b.score - a.score || a.candidateKey.localeCompare(b.candidateKey));
  const { doNow, today } = splitRanking(scored);
  return { doNow, today: today.slice(0, TODAY_LIMIT) };
}

/** A goal, or a reminder about one: something to think about, not something to do now. */
function aboutGoal(item: { kind: string; linkUrl?: string | null }): boolean {
  return item.kind === "GOAL_GAP" || (item.kind === "NUDGE" && item.linkUrl === "/goals");
}

/** Splits ranked items into "Do now" (never goals, PRD FR-BRD-04) and the rest of "Today". */
export function splitRanking<T extends { kind: string; linkUrl?: string | null }>(
  items: readonly T[],
): { doNow: T[]; today: T[] } {
  const doNow = items.filter((i) => !aboutGoal(i)).slice(0, DO_NOW_LIMIT);
  return { doNow, today: items.filter((i) => !doNow.includes(i)) };
}
