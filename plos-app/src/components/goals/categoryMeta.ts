import type { GoalCategory } from "@/hooks/useGoals";

export const GOAL_CATEGORY_META: Record<
  GoalCategory,
  { label: string; bg: string; text: string; dot: string }
> = {
  CAREER: {
    label: "Career",
    bg: "bg-plos-career/15",
    text: "text-plos-career",
    dot: "bg-plos-career",
  },
  HEALTH: {
    label: "Health",
    bg: "bg-plos-health/15",
    text: "text-plos-health",
    dot: "bg-plos-health",
  },
  LEARNING: {
    label: "Learning",
    bg: "bg-plos-learning/15",
    text: "text-plos-learning",
    dot: "bg-plos-learning",
  },
  FINANCE: {
    label: "Finance",
    bg: "bg-plos-finance/15",
    text: "text-plos-finance",
    dot: "bg-plos-finance",
  },
  RELATIONS: {
    label: "Relations",
    bg: "bg-plos-relations/15",
    text: "text-plos-relations",
    dot: "bg-plos-relations",
  },
  PERSONAL: {
    label: "Personal",
    bg: "bg-plos-personal/15",
    text: "text-plos-personal",
    dot: "bg-plos-personal",
  },
};

export const GOAL_CATEGORIES = Object.keys(GOAL_CATEGORY_META) as GoalCategory[];
