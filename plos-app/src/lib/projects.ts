/** Project stages and types (DATABASE §3, PRD FR-PRJ-01..02). Client-safe. */
export const PROJECT_STAGES = ["FOCUS", "LIVE", "IDEA", "PARKED", "ARCHIVED"] as const;
export type ProjectStage = (typeof PROJECT_STAGES)[number];

export const PROJECT_TYPES = ["PERSONAL", "OFFICIAL"] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export const STAGE_LABELS: Record<ProjectStage, string> = {
  FOCUS: "Focus now",
  LIVE: "Live",
  IDEA: "Idea",
  PARKED: "Parked",
  ARCHIVED: "Archived",
};

export const TYPE_LABELS: Record<ProjectType, string> = {
  PERSONAL: "Personal",
  OFFICIAL: "Official",
};

/**
 * The "Focus now" warning (FR-PRJ-02): null when exactly one project is in
 * focus, or when there are no active projects at all (nothing to focus on yet).
 */
export function focusWarning(focusCount: number, activeCount: number): string | null {
  if (focusCount === 1 || activeCount === 0) return null;
  if (focusCount === 0) return "No project is in Focus now. Pick the one that matters most.";
  return `${focusCount} projects are in Focus now. Keep just one to avoid spreading yourself thin.`;
}
