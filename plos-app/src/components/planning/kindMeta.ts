import type { BlockKind } from "@/lib/validations/timeBlock";

/**
 * Visual metadata for each block kind. Tailwind classes — derived from the
 * existing plos.* palette so blocks read like the life-areas in the sidebar.
 */
export const BLOCK_KIND_META: Record<
  BlockKind,
  { label: string; bg: string; ring: string; text: string; bar: string }
> = {
  DEEP_WORK: {
    label: "Deep work",
    bg: "bg-plos-work/15",
    ring: "ring-plos-work/40",
    text: "text-plos-work",
    bar: "bg-plos-work",
  },
  MEETING: {
    label: "Meeting",
    bg: "bg-plos-work/15",
    ring: "ring-plos-work/40",
    text: "text-plos-work",
    bar: "bg-plos-work",
  },
  BREAK: {
    label: "Break",
    bg: "bg-muted",
    ring: "ring-border",
    text: "text-muted-foreground",
    bar: "bg-muted-foreground/40",
  },
  EXERCISE: {
    label: "Exercise",
    bg: "bg-plos-health/15",
    ring: "ring-plos-health/40",
    text: "text-plos-health",
    bar: "bg-plos-health",
  },
  MEAL: {
    label: "Meal",
    bg: "bg-plos-finance/15",
    ring: "ring-plos-finance/40",
    text: "text-plos-finance",
    bar: "bg-plos-finance",
  },
  COMMUTE: {
    label: "Commute",
    bg: "bg-muted",
    ring: "ring-border",
    text: "text-muted-foreground",
    bar: "bg-muted-foreground/40",
  },
  PERSONAL: {
    label: "Personal",
    bg: "bg-plos-personal/15",
    ring: "ring-plos-personal/40",
    text: "text-plos-personal",
    bar: "bg-plos-personal",
  },
  RITUAL: {
    label: "Ritual",
    bg: "bg-plos-ideas/15",
    ring: "ring-plos-ideas/40",
    text: "text-plos-ideas",
    bar: "bg-plos-ideas",
  },
  ADMIN: {
    label: "Admin",
    bg: "bg-plos-career/15",
    ring: "ring-plos-career/40",
    text: "text-plos-career",
    bar: "bg-plos-career",
  },
  LEARNING: {
    label: "Learning",
    bg: "bg-plos-learning/15",
    ring: "ring-plos-learning/40",
    text: "text-plos-learning",
    bar: "bg-plos-learning",
  },
  SLEEP: {
    label: "Sleep",
    bg: "bg-slate-500/15",
    ring: "ring-slate-500/40",
    text: "text-slate-400",
    bar: "bg-slate-500",
  },
  FLEX: {
    label: "Flex",
    bg: "bg-plos-relations/15",
    ring: "ring-plos-relations/40",
    text: "text-plos-relations",
    bar: "bg-plos-relations",
  },
};

export const BLOCK_KINDS = Object.keys(BLOCK_KIND_META) as BlockKind[];
