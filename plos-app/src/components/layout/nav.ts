import {
  BookText,
  CalendarDays,
  CheckCheck,
  CheckSquare,
  ClipboardCheck,
  FolderKanban,
  GraduationCap,
  HeartPulse,
  Inbox,
  LayoutGrid,
  MessageSquare,
  Repeat,
  Settings,
  Store,
  Target,
  Users,
  Wallet,
  type LucideIcon,
  Library,
} from "lucide-react";
import { GROUPED_PILLAR_KEYS } from "@/lib/pillar-groups";
import { PILLARS, type PillarKey } from "@/lib/pillars";

/**
 * Navigation (DESIGN §7.1, PRD §10). Groups and order are fixed; the 8 pillars
 * follow their 6 display groups. Interim items keep v1 pages reachable until replaced.
 */
export interface NavItem {
  href: string;
  label: string;
  /** Accessible name when `label` alone is shared with another destination ("Health pillar"). */
  fullLabel?: string;
  icon: LucideIcon;
  pillar?: PillarKey;
  /** v1 page outside the DESIGN IA, kept reachable until its replacement ships. */
  interim?: boolean;
  /** Extra path prefixes that mark this item active. */
  match?: string[];
  /** Shows a count badge (DESIGN §7.1: Approvals). */
  badge?: "approvals";
}

/** The words after `label` in the full name (" pillar"), for screen readers only. */
export const hiddenSuffix = (item: NavItem) =>
  (item.fullLabel ?? item.label).slice(item.label.length);

export interface NavGroup {
  label: string | null;
  items: NavItem[];
}

export const BOARD: NavItem = {
  href: "/board",
  label: "Board",
  icon: LayoutGrid,
  match: ["/board"],
};

export const SETTINGS: NavItem = { href: "/settings", label: "Settings", icon: Settings };

export const PILLARS_GROUP = "Pillars";

const pillarName = (name: string) => ({ label: name, fullLabel: `${name} pillar` });

export const NAV_GROUPS: NavGroup[] = [
  { label: null, items: [BOARD] },
  {
    label: PILLARS_GROUP,
    items: GROUPED_PILLAR_KEYS.map((key) => ({
      href: `/pillars/${PILLARS[key].slug}`,
      ...pillarName(PILLARS[key].name),
      icon: PILLARS[key].icon,
      pillar: key,
    })),
  },
  {
    label: "Do",
    items: [
      { href: "/tasks", label: "Tasks", icon: CheckSquare },
      { href: "/planning", label: "Planning", icon: CalendarDays },
      { href: "/projects", label: "Projects", icon: FolderKanban },
      { href: "/habits", label: "Habits", icon: Repeat },
      { href: "/inbox", label: "Inbox", icon: Inbox },
      { href: "/goals", label: "Goals", icon: Target, interim: true },
    ],
  },
  {
    label: "Life",
    items: [
      { href: "/finance", label: "Finance", icon: Wallet },
      { href: "/businesses", label: "Businesses", icon: Store },
      { href: "/health", label: "Health", icon: HeartPulse },
      { href: "/relations", label: "Relations", icon: Users },
      { href: "/learning", label: "Learning", icon: GraduationCap },
    ],
  },
  {
    label: "Reflect",
    items: [
      { href: "/journal", label: "Journal", icon: BookText },
      { href: "/reviews", label: "Reviews", icon: ClipboardCheck },
      { href: "/library", label: "Library", icon: Library },
    ],
  },
  {
    label: "AI",
    items: [
      { href: "/chat", label: "Chat", icon: MessageSquare },
      { href: "/approvals", label: "Approvals", icon: CheckCheck, badge: "approvals" },
    ],
  },
];

/** The groups with the owner's own pillar names (FR-PIL-01). */
export function withPillarNames(names: Partial<Record<PillarKey, string>>): NavGroup[] {
  return NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.map((i) => {
      const name = i.pillar && names[i.pillar];
      return name ? { ...i, ...pillarName(name) } : i;
    }),
  }));
}

/** Every destination, including Settings (for the palette and titles). */
export function allDestinations(groups: NavGroup[] = NAV_GROUPS): NavItem[] {
  return [...groups.flatMap((g) => g.items), SETTINGS];
}

export function isActive(item: NavItem, pathname: string): boolean {
  return [item.href, ...(item.match ?? [])].some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** Title for the top bar: the matching destination, else the first path segment. */
export function titleFor(pathname: string, groups: NavGroup[] = NAV_GROUPS): string {
  const item = allDestinations(groups).find((i) => isActive(i, pathname));
  if (item) return item.label;
  if (pathname.startsWith("/_design")) return "Design system";
  // About me lives under Settings.
  if (pathname.startsWith("/profile")) return "Settings";
  if (pathname.startsWith("/backlog")) return "Backlog";
  return "PLOS";
}

/** Detail pages (two or more path segments) show a back arrow on mobile. */
export function parentFor(pathname: string): NavItem | null {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length < 2) return null;
  return allDestinations().find((i) => isActive(i, pathname) && i.href !== pathname) ?? null;
}
