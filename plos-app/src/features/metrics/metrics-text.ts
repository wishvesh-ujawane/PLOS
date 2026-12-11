import type { Metric, MetricKey } from "./use-metrics";

/** Plain-words text for each success metric (PRD §16, IMPLEMENTATION-PLAN 14.8). */
export interface MetricText {
  label: string;
  target: string;
  detail: string;
  /** Where to act when it's below target. */
  link: { href: string; text: string } | null;
}

export const METRIC_AREAS: ReadonlyArray<{ title: string; keys: readonly MetricKey[] }> = [
  { title: "Adoption", keys: ["board_days", "checkins"] },
  { title: "Reflection", keys: ["reviews"] },
  { title: "AI value", keys: ["ai_suggestions", "tier1_undone", "memories_approved"] },
  { title: "Coverage", keys: ["pillar_coverage"] },
  { title: "Finance", keys: ["finance_totals", "finance_reimport", "planner_duplicates"] },
  { title: "Business", keys: ["business_kpis"] },
  { title: "Health", keys: ["workouts"] },
  { title: "Relationships", keys: ["key_date_reminders"] },
  { title: "Planning", keys: ["planning_days"] },
  { title: "Measured outside the app", keys: ["board_speed", "privacy", "regressions"] },
];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const percent = (value: number, total: number) => `${Math.round((value / total) * 100)}%`;

/** "2 of 3 full weeks met · This week so far: 4 days". */
function weekly(m: Metric, unit: string): string {
  const current = m.weeks?.find((w) => !w.complete);
  const sofar = current ? `This week so far: ${plural(current.value, unit)}` : null;
  if (m.status === "NO_DATA") return sofar ? `No full week yet · ${sofar}` : "No full week yet";
  const met = `${m.value} of ${plural(m.total ?? 0, "full week")} met`;
  return sofar ? `${met} · ${sofar}` : met;
}

function share(m: Metric, what: string, empty: string): string {
  if (m.status === "NO_DATA" || !m.total) return empty;
  return `${m.value} of ${m.total} ${what} (${percent(m.value ?? 0, m.total)})`;
}

const below = (m: Metric, href: string, text: string) =>
  m.status === "BELOW" ? { href, text } : null;

export function metricText(m: Metric): MetricText {
  switch (m.key) {
    case "board_days":
      return {
        label: "Days the Board is opened",
        target: "6 or more of 7 days, every week",
        detail: weekly(m, "day"),
        link: null,
      };
    case "checkins":
      return {
        label: "Evening check-ins completed",
        target: "5 or more of 7 days, every week",
        detail: weekly(m, "check-in"),
        link: below(m, "/health", "Check in now"),
      };
    case "reviews":
      return {
        label: "Weekly reviews finalised",
        target: "8 of 8 weeks",
        detail:
          m.status === "NO_DATA"
            ? "No week has ended yet"
            : `${m.value} of ${plural(m.total ?? 0, "week")} reviewed`,
        link: below(m, "/reviews", "Open reviews"),
      };
    case "ai_suggestions":
      return {
        label: "Do now and Today tasks completed",
        target: "60% or more",
        detail: share(
          m,
          "suggested tasks done",
          "Nothing to judge yet. Tasks count from the day after they're suggested",
        ),
        link: null,
      };
    case "tier1_undone":
      return {
        label: "AI-created items undone",
        target: "15% or less",
        detail: share(m, "AI-created items undone", "The AI hasn't created anything yet"),
        link: null,
      };
    case "memories_approved":
      return {
        label: "Memory proposals approved",
        target: "70% or more",
        detail: share(m, "decided proposals approved", "No memory proposal decided yet"),
        link: null,
      };
    case "pillar_coverage":
      return {
        label: "Pillars with an active goal or habit",
        target: "8 of 8",
        detail:
          m.missing && m.missing.length > 0
            ? `${m.value} of ${m.total} · Missing: ${m.missing.join(", ")}`
            : `${m.value} of ${m.total}`,
        link: below(m, "/goals", "Add a goal"),
      };
    case "finance_totals":
      return {
        label: "Imported totals match the file",
        target: "Every import, within ₹1",
        detail:
          m.status === "NO_DATA"
            ? "No Finance Clarity import yet"
            : m.value === 0
              ? `All ${plural(m.total ?? 0, "import")} match`
              : `${m.value} of ${plural(m.total ?? 0, "import")} don't match`,
        link: below(m, "/finance?tab=imports", "Open imports"),
      };
    case "finance_reimport":
      return {
        label: "Re-importing the same file",
        target: "0 duplicates",
        detail:
          m.status === "NO_DATA"
            ? "No file imported twice yet"
            : m.value === 0
              ? `${plural(m.total ?? 0, "repeat import")}, no rows added`
              : `${m.value} of ${plural(m.total ?? 0, "repeat import")} added rows`,
        link: below(m, "/finance?tab=imports", "Open imports"),
      };
    case "planner_duplicates":
      return {
        label: "Planner syncs with identical content",
        target: "0 duplicate snapshots",
        detail:
          m.status === "NO_DATA"
            ? "No planner sync yet"
            : `${plural(m.value ?? 0, "duplicate")} in ${plural(m.total ?? 0, "sync")}`,
        link: null,
      };
    case "business_kpis":
      return {
        label: "Active businesses with a weekly KPI update",
        target: "Every business, every week",
        detail:
          m.status === "NO_DATA"
            ? "No active business with a finished week yet"
            : `${m.value} of ${m.total} business-weeks updated`,
        link: below(m, "/businesses", "Open businesses"),
      };
    case "workouts": {
      // 6 of 8 weeks: up to 2 weeks may fall short.
      const spare = 2 - ((m.total ?? 0) - (m.value ?? 0));
      const allowance =
        m.status !== "ON_TARGET"
          ? ""
          : spare > 0
            ? ` · ${plural(spare, "more week")} can fall short`
            : " · No more weeks can fall short";
      return {
        label: "Weeks with 3 or more workout days",
        target: "6 or more of 8 weeks",
        detail: `${weekly(m, "workout day")}${allowance}`,
        link: below(m, "/health", "Log a workout"),
      };
    }
    case "key_date_reminders":
      return {
        label: "Key dates with a reminder before the date",
        target: "100%",
        detail:
          m.status === "NO_DATA"
            ? "No key date has come up yet"
            : `${m.value} of ${plural(m.total ?? 0, "key date")} reminded ahead`,
        link: below(m, "/settings/notifications", "Check key-date reminders"),
      };
    case "planning_days":
      return {
        label: "Days with a plan and a block done",
        target: "5 or more of 7 days, every week",
        detail: weekly(m, "day"),
        link: below(m, "/planning", "Open planning"),
      };
    case "board_speed":
      return {
        label: "Board load on mobile 4G (p95)",
        target: "2 seconds or less",
        detail: "Measure with a throttled 4G mobile profile (plan task 14.4)",
        link: null,
      };
    case "privacy":
      return {
        label: "Sensitive values in logs or notifications",
        target: "0",
        detail: "Checked by the notification-template test and the security review",
        link: null,
      };
    case "regressions":
      return {
        label: "Kept v1 modules passing their tests",
        target: "100% before release",
        detail: "Checked by CI on every push (unit, integration and end-to-end tests)",
        link: null,
      };
  }
}
