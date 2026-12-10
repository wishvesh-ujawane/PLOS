/**
 * Chat personas shared by the client and server (PRD FR-CHT-01, D7). Builder is
 * developer-only and isn't offered in the persona select.
 */
export const PERSONA_IDS = [
  "coach",
  "mentor",
  "tactician",
  "manager",
  "business",
  "fitness",
  "finance",
  "builder",
] as const;
export type PersonaId = (typeof PERSONA_IDS)[number];

export const PERSONA_OPTIONS: Array<{ id: PersonaId; label: string; description: string }> = [
  { id: "coach", label: "Coach", description: "Habits, routines and accountability." },
  { id: "mentor", label: "Mentor", description: "Reflective: decisions, goals, values." },
  { id: "tactician", label: "Tactician", description: "Execution: ordered, dated tasks." },
  {
    id: "manager",
    label: "PLOS manager",
    description: "Your whole system: priorities across pillars.",
  },
  {
    id: "business",
    label: "Business coach",
    description: "Your businesses: KPIs, next steps, focus.",
  },
  {
    id: "fitness",
    label: "Fitness coach",
    description: "Sleep, workouts, steps and weight (wellness).",
  },
  {
    id: "finance",
    label: "Finance coach",
    description: "Spending, budgets, goals (no product advice).",
  },
];

export function isPersonaId(value: string): value is PersonaId {
  return (PERSONA_IDS as readonly string[]).includes(value);
}

/** Chat tool names → what the chat shows while one runs (API §7.15 `tool` event). */
export const TOOL_LABELS: Record<string, string> = {
  get_spending: "Looking up spending…",
  get_budget_status: "Checking your budget…",
  get_goal_status: "Checking your goals…",
  get_tasks: "Looking at your tasks…",
  get_habits_summary: "Checking your habits…",
  get_upcoming_dates: "Checking upcoming dates…",
  search_memories: "Searching memory…",
  get_business_kpis: "Checking your businesses…",
  get_health_summary: "Checking your health log…",
};
