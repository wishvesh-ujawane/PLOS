/**
 * Business rules shared by the server and the client (PRD §7.10). Pure.
 */
export const BUSINESS_STAGES = [
  "IDEA",
  "VALIDATE",
  "BUILD",
  "LAUNCH",
  "FIRST_REVENUE",
  "GROW",
  "SCALE",
] as const;
export type BusinessStage = (typeof BUSINESS_STAGES)[number];

export const BUSINESS_TYPES = ["SAAS", "EDUCATION", "CONTENT", "SERVICES", "WEBSITE"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const BUSINESS_STATUSES = ["ACTIVE", "PAUSED", "STOPPED"] as const;
export type BusinessStatus = (typeof BUSINESS_STATUSES)[number];

export const STAGE_LABELS: Record<BusinessStage, string> = {
  IDEA: "Idea",
  VALIDATE: "Validate",
  BUILD: "Build",
  LAUNCH: "Launch",
  FIRST_REVENUE: "First revenue",
  GROW: "Grow",
  SCALE: "Scale",
};

export const TYPE_LABELS: Record<BusinessType, string> = {
  SAAS: "SaaS",
  EDUCATION: "Education",
  CONTENT: "Content",
  SERVICES: "Services",
  WEBSITE: "Website",
};

export const STATUS_LABELS: Record<BusinessStatus, string> = {
  ACTIVE: "Active",
  PAUSED: "Paused",
  STOPPED: "Stopped",
};

/** FR-BIZ-03: at most 5 active KPIs per business. */
export const MAX_ACTIVE_KPIS = 5;
/** FR-BIZ-07: an active business with no task done and no KPI update for this long. */
export const INACTIVE_DAYS = 14;

/** Default exit checklist per stage (FR-BIZ-02); every item can be edited. */
export const DEFAULT_CHECKLIST: Record<BusinessStage, string[]> = {
  IDEA: [
    "Write the one-line pitch",
    "Name the customer and the problem you solve",
    "List what they use today instead",
  ],
  VALIDATE: [
    "Talk to 5 possible customers",
    "Get 3 people to say they would pay",
    "Decide the price to test",
  ],
  BUILD: [
    "Define the smallest version that solves the problem",
    "Build it",
    "Have 2 people try it and give feedback",
  ],
  LAUNCH: [
    "Publish the landing page",
    "Announce it where your customers are",
    "Set up a way to take payment",
  ],
  FIRST_REVENUE: [
    "Get the first paying customer",
    "Ask what made them buy",
    "Tag the income with #biz-<slug> in Finance Clarity",
  ],
  GROW: [
    "Pick one growth channel",
    "Set a weekly target for the north-star KPI",
    "Reach the monthly revenue target once",
  ],
  SCALE: [
    "Write down the repeatable process",
    "Automate or hand off one weekly task",
    "Reach the revenue target 3 months in a row",
  ],
};

export function nextStage(stage: BusinessStage): BusinessStage | null {
  return BUSINESS_STAGES[BUSINESS_STAGES.indexOf(stage) + 1] ?? null;
}

const SLUG = /^[a-z0-9-]{2,40}$/;

export function isValidSlug(slug: string): boolean {
  return SLUG.test(slug);
}

/** A slug suggestion from a name: "Interview Prep SaaS" → "interview-prep-saas". */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

/** `#biz-<slug>` tags in a note, lower-case, without repeats (FR-FIN-13). */
export function extractBizTags(note: string | null): string[] {
  if (!note) return [];
  const slugs = [...note.matchAll(/#biz-([a-z0-9-]{2,40})(?![a-z0-9-])/gi)].map((m) =>
    m[1]!.toLowerCase(),
  );
  return [...new Set(slugs)];
}
