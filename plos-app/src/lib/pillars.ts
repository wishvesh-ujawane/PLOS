import {
  BookOpen,
  Briefcase,
  HeartPulse,
  House,
  Leaf,
  Store,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

/** Life pillars (DATABASE `PillarKey`, DESIGN §3.3). Colours are markers only. */
export const PILLAR_KEYS = [
  "HEALTH",
  "FINANCE",
  "CAREER",
  "BUSINESS",
  "RELATIONSHIPS",
  "LEARNING",
  "MIND",
  "HOME",
] as const;

export type PillarKey = (typeof PILLAR_KEYS)[number];

export interface PillarMeta {
  key: PillarKey;
  /** Default name; the owner can rename a pillar (it keeps colour and icon). */
  name: string;
  slug: string;
  icon: LucideIcon;
  /** CSS colour from the theme tokens, e.g. `var(--pillar-health)`. */
  color: string;
}

const meta = (
  key: PillarKey,
  name: string,
  slug: string,
  icon: LucideIcon,
  token: string,
): PillarMeta => ({ key, name, slug, icon, color: `var(--pillar-${token})` });

export const PILLARS: Record<PillarKey, PillarMeta> = {
  HEALTH: meta("HEALTH", "Health", "health", HeartPulse, "health"),
  FINANCE: meta("FINANCE", "Finance", "finance", Wallet, "finance"),
  CAREER: meta("CAREER", "Career", "career", Briefcase, "career"),
  BUSINESS: meta("BUSINESS", "Business", "business", Store, "business"),
  RELATIONSHIPS: meta("RELATIONSHIPS", "Relationships", "relationships", Users, "relationships"),
  LEARNING: meta("LEARNING", "Learning", "learning", BookOpen, "learning"),
  MIND: meta("MIND", "Mind", "mind", Leaf, "mind"),
  HOME: meta("HOME", "Home", "home", House, "home"),
};

export function isPillarKey(value: string): value is PillarKey {
  return (PILLAR_KEYS as readonly string[]).includes(value);
}
