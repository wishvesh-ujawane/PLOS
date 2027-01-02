import {
  BookOpen,
  Brain,
  Briefcase,
  CalendarHeart,
  Circle,
  ClipboardCheck,
  Crosshair,
  Eye,
  FolderKanban,
  GraduationCap,
  Inbox,
  Library,
  MessageSquare,
  Milestone,
  Paperclip,
  Pill,
  Repeat,
  SquareCheckBig,
  Stethoscope,
  Target,
  User,
  Wallet,
  type LucideIcon,
} from "lucide-react-native";

/** The web's icons for the kinds it has (`SearchResults.tsx`), the module's own for the rest. */
const KIND_ICONS: Record<string, LucideIcon> = {
  task: SquareCheckBig,
  project: FolderKanban,
  goal: Target,
  person: User,
  business: Briefcase,
  memory: Brain,
  journal: BookOpen,
  inbox: Inbox,
  note: Library,
  habit: Repeat,
  learning: GraduationCap,
  key_date: CalendarHeart,
  life_event: Milestone,
  vision: Eye,
  focus: Crosshair,
  review: ClipboardCheck,
  medicine: Pill,
  checkup: Stethoscope,
  transaction: Wallet,
  chat: MessageSquare,
  file: Paperclip,
};

/** A neutral icon for a kind added after this app was built. */
export function kindIcon(type: string): LucideIcon {
  return Object.hasOwn(KIND_ICONS, type) ? (KIND_ICONS[type] as LucideIcon) : Circle;
}
