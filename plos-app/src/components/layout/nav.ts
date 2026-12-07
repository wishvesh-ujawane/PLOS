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
  Lightbulb,
  MessageSquare,
  Repeat,
  Settings,
  Store,
  Target,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { PILLAR_KEYS, PILLARS, type PillarKey } from "@/lib/pillars";

/**
 * Navigation (DESIGN §7.1, PRD §10). Groups and order are fixed. Items whose
 * page doesn't exist yet are `hidden` until their phase builds it, so the shell
 * never links to a 404. Interim items keep v1 pages reachable until replaced.
 */
export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  pillar?: PillarKey;
  /** Page not built yet (phase noted). */
  hidden?: boolean;
  /** v1 page outside the DESIGN IA, kept reachable until its replacement ships. */
  interim?: boolean;
  /** Extra path prefixes that mark this item active. */
  match?: string[];
  /** Shows a count badge (DESIGN §7.1: Approvals). */
  badge?: "approvals";
}

export interface NavGroup {
  label: string | null;
  items: NavItem[];
}

export const BOARD: NavItem = {
  // `/board` replaces the v1 dashboard in Phase 8.
  href: "/dashboard",
  label: "Board",
  icon: LayoutGrid,
  match: ["/board"],
};

export const SETTINGS: NavItem = { href: "/settings", label: "Settings", icon: Settings };

export const NAV_GROUPS: NavGroup[] = [
  { label: null, items: [BOARD] },
  {
    label: "Pillars",
    // Pillar pages arrive in Phase 8.
    items: PILLAR_KEYS.map((key) => ({
      href: `/pillars/${PILLARS[key].slug}`,
      label: PILLARS[key].name,
      icon: PILLARS[key].icon,
      pillar: key,
      hidden: true,
    })),
  },
  {
    label: "Do",
    items: [
      { href: "/tasks", label: "Tasks", icon: CheckSquare },
      { href: "/planning", label: "Planning", icon: CalendarDays },
      { href: "/projects", label: "Projects", icon: FolderKanban },
      { href: "/habits", label: "Habits", icon: Repeat },
      { href: "/inbox", label: "Inbox", icon: Inbox, hidden: true },
      { href: "/goals", label: "Goals", icon: Target, interim: true },
      { href: "/ideas", label: "Ideas", icon: Lightbulb, interim: true },
    ],
  },
  {
    label: "Life",
    items: [
      { href: "/finance", label: "Finance", icon: Wallet },
      { href: "/businesses", label: "Businesses", icon: Store, hidden: true },
      { href: "/health", label: "Health", icon: HeartPulse },
      { href: "/relations", label: "Relations", icon: Users },
      { href: "/learning", label: "Learning", icon: GraduationCap },
    ],
  },
  {
    label: "Reflect",
    items: [
      { href: "/journal", label: "Journal", icon: BookText },
      { href: "/reviews/weekly", label: "Reviews", icon: ClipboardCheck, match: ["/reviews"] },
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

/** Groups with hidden items (and then empty groups) removed. */
export function visibleGroups(groups: NavGroup[] = NAV_GROUPS): NavGroup[] {
  return groups
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.hidden) }))
    .filter((g) => g.items.length > 0);
}

/** Every visible destination, including Settings (for the palette and titles). */
export function allDestinations(): NavItem[] {
  return [...visibleGroups().flatMap((g) => g.items), SETTINGS];
}

export function isActive(item: NavItem, pathname: string): boolean {
  return [item.href, ...(item.match ?? [])].some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** Title for the top bar: the matching destination, else the first path segment. */
export function titleFor(pathname: string): string {
  const item = allDestinations().find((i) => isActive(i, pathname));
  if (item) return item.label;
  if (pathname.startsWith("/_design")) return "Design system";
  if (pathname.startsWith("/backlog")) return "Backlog";
  return "PLOS";
}

/** Detail pages (two or more path segments) show a back arrow on mobile. */
export function parentFor(pathname: string): NavItem | null {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length < 2) return null;
  return allDestinations().find((i) => isActive(i, pathname) && i.href !== pathname) ?? null;
}
