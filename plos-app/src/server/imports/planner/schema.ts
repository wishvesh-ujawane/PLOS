import "server-only";
import { z } from "zod";

/**
 * The Master Planner backup object (API §8.1; matches `planner-store.ts` in the
 * planner repo). One schema for direct sync and file upload. Unknown fields
 * are dropped, so a newer planner field doesn't break the sync.
 */
const MAX_ITEMS = 500;
const n = z.number().finite().min(0, "Must be 0 or more.");
/** numeric(14,2) */
const bigMoney = n.max(999_999_999_999.99, "Too large.");
/** numeric(12,2) */
const money = n.max(9_999_999_999.99, "Too large.");
/** numeric(5,2) */
const small = n.max(999.99, "Too large.");
const id = z.string().trim().min(1, "Missing id.").max(100);
const text = z.string().max(200);

const lineItem = z.object({ id, name: text, amount: bigMoney, group: text });
const holding = z.object({
  id,
  name: text,
  category: text,
  value: bigMoney,
  invested: bigMoney,
  sip: money,
  note: z.string().max(2000).optional(),
});
const goal = z.object({
  id,
  name: text,
  priority: z.string().max(50),
  years: small,
  current: bigMoney,
  target: bigMoney,
  inflation: small,
  stepUp: small,
  sip: money,
});
const assumption = z.object({
  className: text,
  expectedReturn: small,
  shortWeight: small,
  mediumWeight: small,
  longWeight: small,
});

const uniqueIds = <T extends { id: string }>(items: T[], ctx: z.RefinementCtx) => {
  const seen = new Set<string>();
  items.forEach((item, i) => {
    if (seen.has(item.id)) {
      ctx.addIssue({ code: "custom", message: "This id is used twice.", path: [i, "id"] });
    }
    seen.add(item.id);
  });
};
const list = <T extends z.ZodType<{ id: string }>>(item: T) =>
  z.array(item).max(MAX_ITEMS).superRefine(uniqueIds);

export const plannerBackupSchema = z.object({
  sampleData: z.boolean(),
  profile: z.object({ age: small, monthlyIncome: bigMoney, monthlyExpenses: bigMoney }),
  holdings: list(holding),
  assets: list(lineItem),
  liabilities: list(lineItem),
  inflows: list(lineItem),
  outflows: list(lineItem),
  goals: list(goal),
  assumptions: z.array(assumption).max(50),
});

export type PlannerBackup = z.infer<typeof plannerBackupSchema>;
export type PlannerLine = z.infer<typeof lineItem>;
export type PlannerHoldingInput = z.infer<typeof holding>;
