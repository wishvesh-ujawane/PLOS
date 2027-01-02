/**
 * Deterministic AI risk tiers (PRD §8.4, ARCHITECTURE §9.5). The model never
 * sets its own tier: it is worked out here from the action type and payload.
 *
 *   0 silent · 1 automatic with 24 h undo · 2 needs approval · 3 never (dropped)
 *
 * Pure module (no database) so the whole tier table is unit-tested.
 */
export type Tier = 0 | 1 | 2 | 3;

export type ActionSource =
  | "CHAT_MESSAGE"
  | "JOURNAL"
  | "DAILY_ENTRY"
  | "REVIEW"
  | "PROFILE_IMPORT"
  | "IMPORT_BATCH"
  | "JOB"
  | "MANUAL"
  | "LIFE_EVENT"
  | "COACH"
  | "GOAL_PLAN"
  | "ROUTINE"
  | "INBOX";

/** Tier 3: never available to the AI, whatever the payload. */
const NEVER = [
  /\.delete$/,
  /^finance\./,
  /^transaction\./,
  /^contact\.(send|message|email|call)/,
  /^settings\./,
  /^permissions?\./,
  /^medical\./,
  /^(log_expense|log_income)$/,
];

/** Silent (tier 0) action types. */
const SILENT = new Set(["nudge.create", "ranking.set"]);

/**
 * Always need approval (tier 2). Coach steps (business, habit) are proposals the
 * owner accepts (owner decision 9 Dec 2026, FR-BIZ-05, FR-HLT-05). Goal plans,
 * new habits and routine changes too (R2a, owner decision 11 Dec 2026): the
 * routine is the one setting the AI may propose changes to, and only through
 * Approvals.
 */
const APPROVAL = new Set([
  "business.step",
  "habit.step",
  "habit.create",
  "goal.create",
  "goal.update",
  "goal_criterion.create",
  "routine.block",
  "business.stage",
  "planning.replan",
  "memory.update",
  "person.create",
  "key_date.create",
  // A Library item from a sorted note or chat (FR-INB-06).
  "note.create",
]);

/** Proposals from these sources always wait for the owner, whatever the action. */
const APPROVAL_SOURCES = new Set<ActionSource>([
  "REVIEW",
  "LIFE_EVENT",
  "GOAL_PLAN",
  "ROUTINE",
  "INBOX",
]);

/** Low-risk creations: tier 1 unless the content raises them to tier 2. */
const UNDOABLE = new Set(["task.create", "idea.create", "today.add", "learning.task"]);

export const MONEY =
  /(₹|\b(rs\.?|inr|rupees?|spend|spent|spending|buy|purchase|pay|paid|payment|invest(ment|ing)?|sip|mutual funds?|stocks?|shares?|equity|loans?|emi|borrow(ing)?|lend(ing)?|credit cards?|debt|insurance|premium|budget|salary|bank)\b)/i;
export const MEDICAL =
  /\b(medicines?|medications?|tablets?|doses?|dosage|pills?|doctor|symptoms?|diagnos\w*|labs?|blood tests?|reports?|prescriptions?|\d+\s?mg|hospital|therapy|clinic|surgery)\b/i;

export interface RiskInput {
  type: string;
  payload: Record<string, unknown>;
  sourceType: ActionSource;
}

/** The payload fields that hold words; the second line is a note's or decision's. */
const TEXT_KEYS = [
  ...["title", "notes", "text", "content", "firstStep"],
  ...["body", "options", "reasoning", "expected"],
];

function textOf(payload: Record<string, unknown>): string {
  return TEXT_KEYS.map((k) => payload[k])
    .filter((v): v is string => typeof v === "string")
    .join(" ");
}

/** True when the content touches money, medicine or other people (always tier 2). */
export function isSensitiveContent(payload: Record<string, unknown>): boolean {
  const text = textOf(payload);
  if (MONEY.test(text) || MEDICAL.test(text)) return true;
  if (typeof payload.personId === "string" && payload.personId) return true;
  return payload.pillarKey === "FINANCE" || payload.pillarKey === "RELATIONSHIPS";
}

export function assessTier({ type, payload, sourceType }: RiskInput): Tier {
  if (NEVER.some((rule) => rule.test(type))) return 3;

  if (type === "memory.create") {
    return payload.sensitivity === "NORMAL" ? 0 : 2;
  }
  if (SILENT.has(type)) return 0;
  if (APPROVAL.has(type)) return 2;

  if (UNDOABLE.has(type)) {
    // Tasks proposed by a review, after a life event or in a goal plan always go to Approvals
    // (PRD §8.4, FR-PRF-06, FR-GOL-04).
    if (APPROVAL_SOURCES.has(sourceType)) return 2;
    if (isSensitiveContent(payload)) return 2;
    return 1;
  }

  // Unknown types are not in the registry: never applied.
  return 3;
}
