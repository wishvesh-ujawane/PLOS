import type { LucideIcon } from "lucide-react-native";
import {
  Activity,
  BarChart3,
  Bell,
  Brain,
  CalendarDays,
  LayoutGrid,
  Link2,
  Lock,
  Sparkle,
  Target,
} from "lucide-react-native";

/**
 * The Settings sections (DESIGN §14.13), keyed by the web's path under
 * `/settings/`, so a link from the server opens the same section here.
 */
export const SETTINGS_SECTIONS = {
  routine: {
    title: "Profile & routine",
    description: "Your work week and the default day for each type.",
    icon: CalendarDays,
  },
  pillars: {
    title: "Pillars",
    description: "Rename the eight pillars and set their order.",
    icon: LayoutGrid,
  },
  memory: {
    title: "Memory",
    description: "What PLOS remembers about you, and what it shouldn't.",
    icon: Brain,
  },
  ai: {
    title: "AI model",
    description: "Which AI model PLOS uses, without redeploying.",
    icon: Sparkle,
  },
  "ai-usage": {
    title: "AI usage",
    description: "AI calls, tokens and cost by feature and month.",
    icon: BarChart3,
  },
  connections: {
    title: "Connections",
    description: "Access tokens for the Master Planner sync.",
    icon: Link2,
  },
  diagnostics: {
    title: "System health",
    description: "Check imports, jobs, backups, AI, email and reviews.",
    icon: Activity,
  },
  metrics: {
    title: "Success metrics",
    description: "How PLOS is doing against its 8-week goals.",
    icon: Target,
  },
  data: {
    title: "Data & account",
    description: "Export, restore, or delete your account.",
    icon: Lock,
  },
  notifications: {
    title: "Notifications",
    description: "Push and email reminders, quiet hours and devices.",
    icon: Bell,
  },
} satisfies Record<string, { title: string; description: string; icon: LucideIcon }>;

export type SettingsSectionKey = keyof typeof SETTINGS_SECTIONS;

export function isSettingsSection(key: string): key is SettingsSectionKey {
  return Object.hasOwn(SETTINGS_SECTIONS, key);
}
