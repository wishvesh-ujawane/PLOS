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
  "career",
  "family",
  "builder",
] as const;
export type PersonaId = (typeof PERSONA_IDS)[number];

/** New chats start with the chief of staff (owner decision, 22 Dec 2026). */
export const DEFAULT_PERSONA: PersonaId = "manager";

/**
 * Personas added after the first Android release, and the older one that app
 * shows instead: it rejects a chat list with a persona it doesn't know.
 */
const LEGACY_PERSONA: Partial<Record<PersonaId, PersonaId>> = {
  career: "mentor",
  family: "coach",
};

/** The persona every released app can read; `personaId` in the API is the real one. */
export function legacyPersona(id: PersonaId): PersonaId {
  return LEGACY_PERSONA[id] ?? id;
}

export const PERSONA_OPTIONS: Array<{ id: PersonaId; label: string; description: string }> = [
  {
    id: "manager",
    label: "PLOS manager",
    description: "Your chief of staff: priorities across pillars.",
  },
  { id: "coach", label: "Coach", description: "Habits, routines and accountability." },
  { id: "mentor", label: "Mentor", description: "Reflective: decisions, goals, values." },
  { id: "tactician", label: "Tactician", description: "Execution: ordered, dated tasks." },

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
  {
    id: "career",
    label: "Career coach",
    description: "Your job, skills, exams and next move.",
  },
  {
    id: "family",
    label: "Family assistant",
    description: "Family, key dates and home (never contacts anyone).",
  },
];

export function isPersonaId(value: string): value is PersonaId {
  return (PERSONA_IDS as readonly string[]).includes(value);
}

/** Said when a note, an Inbox item or a memory is deleted (C-07, USER-STORIES O-6). */
export const QUOTED_IN_CHAT = "A chat reply that quoted it stays until you delete that chat.";

/** Chat tool names → what the chat shows while one runs (API §7.15 `tool` event). */
export const TOOL_LABELS: Record<string, string> = {
  get_spending: "Looking up spending…",
  get_budget_status: "Checking your budget…",
  get_goal_status: "Checking your goals…",
  get_tasks: "Looking at your tasks…",
  get_habits_summary: "Checking your habits…",
  get_upcoming_dates: "Checking upcoming dates…",
  search_memories: "Searching memory…",
  search_library: "Searching your Library…",
  get_business_kpis: "Checking your businesses…",
  get_health_summary: "Checking your health log…",
  get_projects: "Looking at your projects…",
  get_people: "Checking your people list…",
  search_journal: "Searching your journal…",
};
