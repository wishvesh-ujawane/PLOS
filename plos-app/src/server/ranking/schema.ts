import { z } from "zod";

/** Stored ranked items (DATABASE §9.6 `daily_rankings.items`, Zod `RankedItems`). */
const rankedItemSchema = z.object({
  candidateKey: z.string(),
  kind: z.enum(["TASK", "GOAL_GAP", "KEY_DATE", "NUDGE"]),
  refId: z.string(),
  title: z.string(),
  pillarKey: z.string().nullable(),
  score: z.number(),
  reason: z.string(),
  firstStep: z.string(),
  effortMin: z.number(),
  reasonSource: z.enum(["RULE", "AI"]),
  ruleReason: z.string().optional(),
  dueDate: z.string().nullable(),
  linkUrl: z.string().nullable(),
  // Rows stored before F8 have no factors; they're recomputed when data changes.
  why: z
    .array(
      z.object({
        factor: z.enum(["urgency", "importance", "neglect", "time_fit", "effort", "feedback"]),
        text: z.string(),
        effect: z.enum(["up", "down", "neutral"]),
      }),
    )
    .default([]),
});
export const rankedItemsSchema = z.array(rankedItemSchema);
