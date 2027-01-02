import { formatDay, formatMinutes, isIsoDate } from "@/lib/dates";
import { isPillarKey, PILLARS } from "@/lib/pillars";
import type { Approval } from "./use-approvals";

export interface ProposalFact {
  label: string;
  value: string;
}

const REPEATS: Record<string, string> = {
  DAILY: "Every day",
  WEEKLY: "Every week",
  MONTHLY: "Every month",
};
const DAY_TYPES: Record<string, string> = {
  WFH: "Work-from-home days",
  WFO: "Office days",
  SATURDAY: "Saturdays",
  SUNDAY: "Sundays",
};
const SLOTS: Record<string, string> = { WEEKNIGHT: "A weeknight", WEEKEND: "The weekend" };
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * What a proposal would set, beyond its title and reason (FR-APR-01, DESIGN §14.11). The
 * payload is AI output, so only known fields of the right type are shown, as plain text.
 */
export function proposalFacts(a: Pick<Approval, "proposal">, today: string): ProposalFact[] {
  const p = a.proposal;
  const text = (key: string) => (typeof p[key] === "string" ? p[key].trim() || null : null);
  const minute = (key: string) => (typeof p[key] === "number" ? p[key] : null);
  const day = (key: string) => {
    const value = text(key);
    return value && isIsoDate(value) ? formatDay(value, { weekday: true, today }) : null;
  };
  const oneOf = (key: string, words: Record<string, string>) => words[text(key) ?? ""] ?? null;

  const pillar = text("pillarKey");
  const start = minute("startMin");
  const end = minute("endMin");
  const at = minute("timeMin");
  const length = minute("estimateMin") ?? minute("effortMin") ?? minute("minutes");
  const weekdays = Array.isArray(p.daysOfWeek)
    ? p.daysOfWeek.flatMap((d) => (typeof d === "number" ? (WEEKDAYS[d - 1] ?? []) : []))
    : [];
  const perWeek = minute("timesPerWeek");

  const facts: Array<[string, string | null]> = [
    ["Due", day("dueDate")],
    ["Target date", day("targetDate")],
    ["Date", day("date")],
    ["Planned for", p.today === true ? "Today" : null],
    ["Priority", text("priority")],
    ["Pillar", pillar && isPillarKey(pillar) ? PILLARS[pillar].name : null],
    [
      "Repeats",
      p.repeatsYearly === true
        ? "Every year"
        : (oneOf("repeatRule", REPEATS) ?? (perWeek ? `${perWeek} times a week` : null)),
    ],
    ["Days", weekdays.length ? weekdays.join(", ") : oneOf("workMode", DAY_TYPES)],
    [
      "Time",
      start !== null && end !== null
        ? `${formatMinutes(start)}–${formatMinutes(end)}`
        : at !== null
          ? formatMinutes(at)
          : null,
    ],
    ["Takes", length ? `${length} min` : null],
    ["Best on", oneOf("slot", SLOTS)],
    ["First step", text("firstStep")],
    ["Person", text("personName")],
    ["Relationship", text("relationship")],
    ["City", text("city")],
    ["Details", text("details") ?? text("description")],
    ["Notes", text("notes")],
    // A note or decision (B-09, FR-LIB-02).
    ["Text", text("body")],
    ["Other options", text("options")],
    ["Reasoning", text("reasoning")],
    ["Expected", text("expected")],
  ];
  return facts.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}
