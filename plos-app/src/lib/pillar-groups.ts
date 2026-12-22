import type { PillarKey } from "./pillars";

/**
 * How the 8 stored pillars are grouped on screen (owner decision, 22 Dec 2026;
 * DESIGN §7.1). Display only: data, scores and pages stay per pillar. Pure, so
 * the Android app shares it.
 */
export interface PillarGroup {
  label: string;
  pillars: readonly PillarKey[];
}

export const PILLAR_GROUPS: readonly PillarGroup[] = [
  { label: "Financial", pillars: ["FINANCE"] },
  { label: "Career & Business", pillars: ["CAREER", "BUSINESS"] },
  { label: "Health", pillars: ["HEALTH"] },
  { label: "Family & Relationships", pillars: ["RELATIONSHIPS", "HOME"] },
  { label: "Learning & Growth", pillars: ["LEARNING"] },
  { label: "Mind & Personal", pillars: ["MIND"] },
];

/** The 8 pillars in display-group order. */
export const GROUPED_PILLAR_KEYS: readonly PillarKey[] = PILLAR_GROUPS.flatMap((g) => g.pillars);

/** The display group a pillar belongs to. */
export function pillarGroupLabel(key: PillarKey): string {
  return PILLAR_GROUPS.find((g) => g.pillars.includes(key))?.label ?? "";
}
