import type { Href } from "expo-router";
import {
  BookText,
  CalendarDays,
  CheckCheck,
  ClipboardCheck,
  FolderKanban,
  GraduationCap,
  HeartPulse,
  Inbox,
  LayoutGrid,
  Library,
  MessageSquare,
  Repeat,
  Settings,
  SquareCheck,
  Store,
  Target,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react-native";

/**
 * Every destination, in the groups and order of DESIGN §7.1 (the web's
 * `components/layout/nav.ts`). An item without a `route` has no screen in the
 * app yet and isn't shown, so More never leads to a missing screen. Pillar
 * pages open from the Board, as on the web.
 */
export interface Destination {
  label: string;
  icon: LucideIcon;
  route?: Href;
}

export interface DestinationGroup {
  label: string | null;
  items: Destination[];
}

export const BOARD: ShownDestination = { label: "Board", icon: LayoutGrid, route: "/board" };
export const SETTINGS: ShownDestination = { label: "Settings", icon: Settings, route: "/settings" };

export const DESTINATION_GROUPS: DestinationGroup[] = [
  { label: null, items: [BOARD] },
  {
    label: "Do",
    items: [
      { label: "Tasks", icon: SquareCheck, route: "/tasks" },
      { label: "Planning", icon: CalendarDays, route: "/planning" },
      { label: "Projects", icon: FolderKanban, route: "/projects" },
      { label: "Habits", icon: Repeat, route: "/habits" },
      { label: "Inbox", icon: Inbox, route: "/inbox" },
      { label: "Goals", icon: Target, route: "/goals" },
    ],
  },
  {
    label: "Life",
    items: [
      { label: "Finance", icon: Wallet, route: "/finance" },
      { label: "Businesses", icon: Store, route: "/businesses" },
      { label: "Health", icon: HeartPulse, route: "/health" },
      { label: "Relations", icon: Users, route: "/relations" },
      { label: "Learning", icon: GraduationCap, route: "/learning" },
    ],
  },
  {
    label: "Reflect",
    items: [
      { label: "Journal", icon: BookText, route: "/journal" },
      { label: "Reviews", icon: ClipboardCheck, route: "/reviews" },
      { label: "Library", icon: Library, route: "/library" },
    ],
  },
  {
    label: "AI",
    items: [
      { label: "Chat", icon: MessageSquare, route: "/chat" },
      { label: "Approvals", icon: CheckCheck, route: "/approvals" },
    ],
  },
];

export interface ShownDestination extends Destination {
  route: Href;
}

/** Groups with only the destinations that have a screen, and no empty groups. */
export function shownGroups(
  groups: DestinationGroup[] = DESTINATION_GROUPS,
): { label: string | null; items: ShownDestination[] }[] {
  return groups
    .map((group) => ({
      label: group.label,
      items: group.items.filter((item): item is ShownDestination => item.route !== undefined),
    }))
    .filter((group) => group.items.length > 0);
}
