import {
  BookOpen,
  Briefcase,
  Car,
  Coffee,
  Dumbbell,
  Inbox,
  Moon,
  Shuffle,
  Sparkles,
  Sun,
  User,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { BlockKind, WorkMode } from "@/lib/planning";

/** Block types (DESIGN §8.26): label, icon and whether it's a focus type (accent rule). */
export const KIND_META: Record<BlockKind, { label: string; icon: LucideIcon; focus: boolean }> = {
  DEEP_WORK: { label: "Deep work", icon: Briefcase, focus: true },
  MEETING: { label: "Meeting", icon: Users, focus: false },
  BREAK: { label: "Break", icon: Coffee, focus: false },
  EXERCISE: { label: "Exercise", icon: Dumbbell, focus: true },
  MEAL: { label: "Meal", icon: Coffee, focus: false },
  COMMUTE: { label: "Commute", icon: Car, focus: false },
  PERSONAL: { label: "Personal", icon: User, focus: false },
  RITUAL: { label: "Ritual", icon: Sun, focus: false },
  ADMIN: { label: "Admin", icon: Inbox, focus: false },
  LEARNING: { label: "Learning", icon: BookOpen, focus: true },
  SLEEP: { label: "Sleep", icon: Moon, focus: false },
  FLEX: { label: "Flex", icon: Shuffle, focus: false },
};

export const AI_ICON = Sparkles;

export const WORK_MODE_LABELS: Record<WorkMode, string> = {
  WFH: "WFH",
  WFO: "WFO",
  SATURDAY: "Sat",
  SUNDAY: "Sun",
};

export const WORK_MODE_NAMES: Record<WorkMode, string> = {
  WFH: "Work from home",
  WFO: "Work from office",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};
