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
  dueDate: z.string().nullable(),
  linkUrl: z.string().nullable(),
});
export const rankedItemsSchema = z.array(rankedItemSchema);
