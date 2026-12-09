import { diffDays } from "@/lib/dates";
import type { Candidate, RankContext } from "./rules";

/** "Why am I seeing this?" for ranked items (PRD principle 4 and §8.3, F8). */
export type WhyFactor = "urgency" | "importance" | "neglect" | "time_fit" | "effort" | "feedback";

export interface WhyLine {
  factor: WhyFactor;
  text: string;
  /** Whether this factor raised or lowered the item's place. */
  effect: "up" | "down" | "neutral";
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const effectOf = (factor: number): WhyLine["effect"] =>
  factor > 1 ? "up" : factor < 1 ? "down" : "neutral";

function urgencyText(c: Candidate, today: string): string {
  switch (c.kind) {
    case "TASK": {
      if (!c.dueDate) return c.plannedFor === today ? "Planned for today" : "No due date";
      const d = diffDays(today, c.dueDate);
      if (d < 0) return `Overdue by ${plural(-d, "day")}`;
      if (d === 0) return "Due today";
      return d === 1 ? "Due tomorrow" : `Due in ${d} days`;
    }
    case "GOAL_GAP":
      return c.goalStatus === "OFF_TRACK" ? "The goal is off track" : "The goal is falling behind";
    case "KEY_DATE": {
      const d = c.daysAway ?? 0;
      return d === 0
        ? "The date is today"
        : d === 1
          ? "The date is tomorrow"
          : `The date is in ${d} days`;
    }
    case "NUDGE":
      return "Raised by a check on your data";
  }
}

function importanceText(c: Candidate): string {
  switch (c.kind) {
    case "TASK":
      return `${c.priority ?? "P3"} priority${c.goalLinked ? ", linked to a goal" : ""}`;
    case "GOAL_GAP":
      return "A goal you set";
    case "KEY_DATE":
      return "A key date you track";
    case "NUDGE":
      return c.severity === "ALERT"
        ? "Marked as an alert"
        : c.severity === "WARN"
          ? "Marked as a warning"
          : "For your information";
  }
}

/**
 * The factors behind an item's score, in plain words (PRD principle 4 and
 * §8.3, F8). `rank` passes the factor values it used; facts only, no AI.
 */
export function explain(
  c: Candidate,
  ctx: RankContext,
  flags: {
    urgency: number;
    importance: number;
    effortFactor: number;
    effortMin: number;
    notRelevant: boolean;
    similar: boolean;
  },
): WhyLine[] {
  const lines: WhyLine[] = [
    { factor: "urgency", text: urgencyText(c, ctx.today), effect: effectOf(flags.urgency) },
    { factor: "importance", text: importanceText(c), effect: effectOf(flags.importance) },
  ];
  if (c.pillarKey && ctx.neglected.has(c.pillarKey)) {
    lines.push({
      factor: "neglect",
      text: "This pillar has a low score or no activity for 7 days",
      effect: "up",
    });
  }
  if (ctx.nextFreeMinutes !== null) {
    lines.push(
      flags.effortMin <= ctx.nextFreeMinutes
        ? {
            factor: "time_fit",
            text: `Fits your next free slot (${ctx.nextFreeMinutes} min)`,
            effect: "up",
          }
        : {
            factor: "time_fit",
            text: `Longer than your next free slot (${ctx.nextFreeMinutes} min)`,
            effect: "neutral",
          },
    );
  }
  const effort = flags.effortFactor;
  lines.push({
    factor: "effort",
    text:
      effort < 1
        ? `Quick: about ${flags.effortMin} min`
        : effort > 1
          ? `About ${flags.effortMin} min, so it ranks a little lower`
          : `About ${flags.effortMin} min`,
    effect: effort < 1 ? "up" : effort > 1 ? "down" : "neutral",
  });
  if (flags.notRelevant) {
    lines.push({ factor: "feedback", text: "You marked it not relevant", effect: "down" });
  } else if (flags.similar) {
    lines.push({
      factor: "feedback",
      text: "Similar to something you marked not relevant",
      effect: "down",
    });
  }
  return lines;
}
