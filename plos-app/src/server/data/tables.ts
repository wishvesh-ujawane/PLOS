import "server-only";

/**
 * Every user-owned table in the export (DATABASE §15.2, PRD FR-DAT-01), in an
 * order where each table comes after the tables it points to, so a restore
 * can insert in this order and delete in reverse. `refs` lists the columns
 * that point at other exported tables (checked on restore); `json` the JSON
 * columns. A test checks this list against the database, so a new table
 * can't be left out silently.
 */
export interface TableSpec {
  table: string;
  /** Prisma client delegate name. */
  model: string;
  json?: readonly string[];
  /** The migration that added the table, when older exports that restore don't have it. */
  since?: string;
  refs?: Readonly<Record<string, string>>;
  /** What the file holds of a row, when that isn't all of it. */
  exported?: (row: Record<string, unknown>) => Record<string, unknown>;
}

/**
 * A PDF's text is read from the file again after a restore: a few dozen long PDFs would
 * make the export too big to restore (4 MB) or even to download. What AI read or the owner
 * corrected is kept.
 */
const withoutPdfText = (row: Record<string, unknown>) =>
  row.textSource === "PDF"
    ? { ...row, text: null, textStatus: "NONE", textSource: null, textPartial: false, textTries: 0 }
    : row;

export const EXPORT_TABLES: readonly TableSpec[] = [
  { table: "pillars", model: "pillar" },
  { table: "people", model: "person" },
  { table: "contact_logs", model: "contactLog", refs: { personId: "people" } },
  { table: "key_dates", model: "keyDate", refs: { personId: "people" } },
  { table: "focuses", model: "focus" },
  { table: "visions", model: "vision" },
  // Its north-star KPI is set after the KPIs exist (the two point at each other).
  { table: "businesses", model: "business", refs: { northStarKpiId: "business_kpis" } },
  { table: "business_kpis", model: "businessKpi", refs: { businessId: "businesses" } },
  { table: "kpi_entries", model: "kpiEntry", refs: { kpiId: "business_kpis" } },
  {
    table: "business_checklist_items",
    model: "businessChecklistItem",
    refs: { businessId: "businesses" },
  },
  { table: "habits", model: "habit", refs: { pillarId: "pillars" } },
  { table: "habit_logs", model: "habitLog", refs: { habitId: "habits" } },
  {
    table: "goals",
    model: "goal",
    refs: { pillarId: "pillars", habitId: "habits", businessKpiId: "business_kpis" },
  },
  { table: "goal_criteria", model: "goalCriterion", refs: { goalId: "goals" } },
  { table: "projects", model: "project", refs: { pillarId: "pillars", businessId: "businesses" } },
  { table: "ai_actions", model: "aiAction", json: ["payload", "proposedPayload", "undoData"] },
  {
    table: "tasks",
    model: "task",
    refs: {
      pillarId: "pillars",
      personId: "people",
      aiActionId: "ai_actions",
      projectId: "projects",
      goalId: "goals",
      businessId: "businesses",
    },
  },
  { table: "subtasks", model: "subtask", refs: { taskId: "tasks" } },
  {
    table: "template_blocks",
    model: "templateBlock",
    refs: { habitId: "habits", projectId: "projects" },
  },
  {
    table: "time_blocks",
    model: "timeBlock",
    refs: {
      templateBlockId: "template_blocks",
      taskId: "tasks",
      habitId: "habits",
      projectId: "projects",
    },
  },
  { table: "learning_items", model: "learningItem", refs: { pillarId: "pillars" } },
  { table: "inbox_items", model: "inboxItem" },
  {
    table: "notes",
    model: "note",
    since: "202612311200_library_notes",
    refs: { pillarId: "pillars" },
  },
  {
    table: "attachments",
    model: "attachment",
    since: "202701021800_attachments",
    refs: { inboxItemId: "inbox_items", noteId: "notes" },
    exported: withoutPdfText,
  },
  { table: "daily_entries", model: "dailyEntry" },
  { table: "journals", model: "journal", json: ["contentJson"] },
  { table: "daily_rankings", model: "dailyRanking", json: ["items"] },
  { table: "ranking_feedback", model: "rankingFeedback" },
  { table: "nudges", model: "nudge", refs: { pillarId: "pillars" } },
  { table: "profile_sections", model: "profileSection", refs: { pillarId: "pillars" } },
  { table: "profile_revisions", model: "profileRevision", refs: { sectionId: "profile_sections" } },
  { table: "life_events", model: "lifeEvent", refs: { pillarId: "pillars" } },
  { table: "reviews", model: "review", json: ["aiDraft"] },
  {
    table: "review_pillars",
    model: "reviewPillar",
    refs: { reviewId: "reviews", pillarId: "pillars" },
  },
  { table: "health_logs", model: "healthLog" },
  { table: "medications", model: "medication" },
  { table: "medication_doses", model: "medicationDose", refs: { medicationId: "medications" } },
  { table: "checkups", model: "checkup" },
  { table: "finance_categories", model: "financeCategory" },
  {
    table: "finance_category_aliases",
    model: "financeCategoryAlias",
    refs: { categoryId: "finance_categories" },
  },
  {
    table: "finance_note_rules",
    model: "financeNoteRule",
    refs: { categoryId: "finance_categories" },
  },
  { table: "import_batches", model: "importBatch", json: ["preview", "totals"] },
  {
    table: "finance_transactions",
    model: "financeTransaction",
    refs: {
      importBatchId: "import_batches",
      categoryId: "finance_categories",
      businessId: "businesses",
    },
  },
  { table: "liability_terms", model: "liabilityTerm" },
  {
    table: "planner_snapshots",
    model: "plannerSnapshot",
    json: ["profile", "assumptions"],
    refs: { importBatchId: "import_batches" },
  },
  { table: "planner_holdings", model: "plannerHolding", refs: { snapshotId: "planner_snapshots" } },
  {
    table: "planner_line_items",
    model: "plannerLineItem",
    refs: { snapshotId: "planner_snapshots" },
  },
  { table: "planner_goals", model: "plannerGoal", refs: { snapshotId: "planner_snapshots" } },
  { table: "chat_sessions", model: "chatSession" },
  { table: "chat_messages", model: "chatMessage", refs: { sessionId: "chat_sessions" } },
  {
    table: "ai_memories",
    model: "aiMemory",
    refs: { pillarId: "pillars", supersedesId: "ai_memories" },
  },
  // Hashes only, so a restored or moved account doesn't learn the deleted ones again (ADL #73).
  {
    table: "forgotten_memories",
    model: "forgottenMemory",
    since: "202701021850_forgotten_memories",
  },
  { table: "ai_usage", model: "aiUsage" },
  { table: "notification_prefs", model: "notificationPref" },
  { table: "notification_logs", model: "notificationLog" },
  { table: "backlog_items", model: "backlogItem" },
  // Its ends point at several tables, so a restore drops what it can't find (restore-file.ts).
  { table: "links", model: "link", since: "202701021820_links" },
];

/**
 * User tables left out on purpose: sign-in secrets and devices (Secret,
 * DATABASE §15.2), tokens that can't work without their secret, and
 * short-lived operational rows.
 */
export const NOT_EXPORTED = [
  "sessions",
  "password_reset_tokens",
  "api_tokens",
  "push_subscriptions",
  "idempotency_keys",
  "job_runs",
] as const;

/** Owner settings on `users` that travel with the data (never email or password). */
export const SETTINGS_FIELDS = [
  "firstName",
  "lastName",
  "timeZone",
  "theme",
  "quietStartMin",
  "quietEndMin",
  "aiLearnFromJournal",
  "secondIncomeTarget",
  "workModeByWeekday",
  "onboardedAt",
  "aiModel",
] as const;

/** The last migration, written into every export. */
export const EXPORT_SCHEMA_VERSION = "202701021850_forgotten_memories";

/**
 * Exports that can be restored: this version's, and earlier ones since which
 * the schema only gained things (a missing column takes its default). When a
 * migration renames, removes or tightens something, the older ones go.
 */
export const RESTORABLE_VERSIONS: readonly string[] = [
  "202612112100_autopilot_r2a",
  "202612172330_session_kind",
  "202612180130_push_kind",
  "202612221930_trust_fixes",
  "202612301330_inbox_source",
  "202612310100_goal_start_value",
  "202612311200_library_notes",
  "202701021800_attachments",
  "202701021810_chat_memory_ids",
  "202701021820_links",
  "202701021830_decision_outcome",
  "202701021840_attachment_text",
  EXPORT_SCHEMA_VERSION,
];
export const EXPORT_FORMAT = "plos-export";
