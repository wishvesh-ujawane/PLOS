import { diffDays } from "./dates";

/** Goal rules (PRD FR-GOL-01..02, DATABASE §6.15). Client-safe. */
export const GOAL_HORIZONS = ["SHORT", "MEDIUM", "LONG"] as const;
export type GoalHorizon = (typeof GOAL_HORIZONS)[number];

/** Every goal measure (FR-GOL-01). */
export const AVAILABLE_MEASURES = [
  "MANUAL",
  "HABIT_STREAK",
  "PLANNER_GOAL",
  "BUSINESS_KPI",
  "HEALTH_METRIC",
] as const;
export type GoalMeasure =
  "MANUAL" | "PLANNER_GOAL" | "BUSINESS_KPI" | "HABIT_STREAK" | "HEALTH_METRIC";

export type GoalStatus = "ON_TRACK" | "AT_RISK" | "OFF_TRACK";

export const HORIZON_LABELS: Record<GoalHorizon, string> = {
  SHORT: "Short term",
  MEDIUM: "Medium term",
  LONG: "Long term",
};

export const STATUS_LABELS: Record<GoalStatus, string> = {
  ON_TRACK: "On track",
  AT_RISK: "At risk",
  OFF_TRACK: "Off track",
};

/** How far behind the expected progress a goal can be before it's at risk / off track (points). */
export const AT_RISK_GAP = 10;
export const OFF_TRACK_GAP = 25;

function clampPercent(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** Progress from a target and a current value; null when there's no usable target. */
export function valueProgress(target: number | null, current: number | null): number | null {
  if (target === null || target <= 0 || current === null) return null;
  return clampPercent((current / target) * 100);
}

/**
 * Progress of a manual goal (FR-GOL-01). With a starting value above the target
 * (e.g. 80 kg to 70 kg) it measures the way down; otherwise it counts up.
 */
export function manualProgress(
  target: number | null,
  start: number | null,
  current: number | null,
): number | null {
  return start !== null && target !== null && target < start
    ? healthProgress(target, start, current)
    : valueProgress(target, current);
}

/**
 * Progress of a goal measured by a health metric (FR-GOL-01). `start` is the
 * metric's value when the goal began; until there is one, nothing can have
 * been gained, so progress is 0. A target below the start (e.g. weight)
 * measures the way down. Null when it can't be worked out right now.
 */
export function healthProgress(
  target: number | null,
  start: number | null,
  current: number | null,
): number | null {
  if (start === null) return 0;
  if (target === null || current === null) return null;
  if (target < start) return clampPercent(((start - current) / (start - target)) * 100);
  return valueProgress(target, current);
}

/**
 * On track / At risk / Off track (FR-GOL-02): actual progress compared with
 * the straight-line progress expected between the start and the target date.
 * Null without a target date, or once the goal is complete.
 */
export function goalStatus(
  progress: number,
  startedOn: string,
  targetDate: string | null,
  today: string,
): GoalStatus | null {
  if (targetDate === null || progress >= 100) return null;
  if (today > targetDate) return "OFF_TRACK";
  const total = diffDays(startedOn, targetDate);
  const elapsed = diffDays(startedOn, today);
  const expected = total <= 0 ? 100 : clampPercent((elapsed / total) * 100);
  const gap = expected - progress;
  if (gap <= AT_RISK_GAP) return "ON_TRACK";
  if (gap <= OFF_TRACK_GAP) return "AT_RISK";
  return "OFF_TRACK";
}

/** v1 goal categories (chat tools, Phase 10 rebuild) → pillar keys. */
export const CATEGORY_PILLAR: Record<string, string> = {
  CAREER: "CAREER",
  HEALTH: "HEALTH",
  LEARNING: "LEARNING",
  FINANCE: "FINANCE",
  RELATIONS: "RELATIONSHIPS",
  PERSONAL: "MIND",
};
