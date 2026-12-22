import { z } from "zod";
import { isIsoDate } from "@/lib/dates";

/** Finance and import request schemas (API §7.10–§7.11). Unknown fields are rejected. */
export const FINANCE_CLASS_VALUES = [
  "SPEND",
  "INCOME",
  "SAVING_TRANSFER",
  "DEBT_PAYMENT",
  "RECONCILIATION",
] as const;
export type FinanceClassValue = (typeof FINANCE_CLASS_VALUES)[number];

export const IMPORT_SOURCE_VALUES = [
  "FINANCE_CLARITY_CSV",
  "PLANNER_JSON",
  "PLANNER_SYNC",
  "LIFEBOARD_JSON",
  "PROFILE_MD",
  "PLOS_EXPORT",
] as const;

const id = z.string().min(1);
const categoryName = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(60, "Keep it under 60 characters.");
const key = z.string().trim().min(1).max(100);

export const idParamsSchema = z.object({ id });

export const importListQuerySchema = z
  .object({
    source: z.enum(IMPORT_SOURCE_VALUES).optional(),
    cursor: z.string().regex(/^\d+$/).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

const mappingTarget = z.union([
  z
    .object({
      sourceName: z.string().min(1).max(200),
      categoryId: id,
      /** Changes the category's class (re-classifies its category-classed rows). */
      class: z.enum(FINANCE_CLASS_VALUES).optional(),
    })
    .strict(),
  z
    .object({
      sourceName: z.string().min(1).max(200),
      newCategory: z.object({ name: categoryName, class: z.enum(FINANCE_CLASS_VALUES) }).strict(),
    })
    .strict(),
]);

export const mappingsBodySchema = z
  .object({ mappings: z.array(mappingTarget).min(1).max(200) })
  .strict();
export type MappingsBody = z.infer<typeof mappingsBodySchema>;

/** Optional: without a body, rows that look already imported are skipped. */
export const importConfirmSchema = z
  .object({ includeLikelyDuplicates: z.boolean().optional() })
  .strict();
export type ImportConfirmInput = z.infer<typeof importConfirmSchema>;

export const categoryCreateSchema = z
  .object({
    name: categoryName,
    class: z.enum(FINANCE_CLASS_VALUES),
    planLineKey: key.nullable().optional(),
    plannerGoalKey: key.nullable().optional(),
  })
  .strict();
export type CategoryCreateInput = z.infer<typeof categoryCreateSchema>;

export const categoryUpdateSchema = z
  .object({
    name: categoryName.optional(),
    class: z.enum(FINANCE_CLASS_VALUES).optional(),
    planLineKey: key.nullable().optional(),
    plannerGoalKey: key.nullable().optional(),
    archived: z.boolean().optional(),
  })
  .strict();
export type CategoryUpdateInput = z.infer<typeof categoryUpdateSchema>;

const moneyText = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter an amount like 25000 or 25000.50.")
  .refine((v) => Number(v) > 0, "Must be more than 0.");
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM.");
const isoDate = z.string().refine(isIsoDate, "Enter a real date, like 2026-12-31.");

export const monthQuerySchema = z.object({ month: month.optional() }).strict();

export const transactionsQuerySchema = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    categoryId: id.optional(),
    class: z.enum(FINANCE_CLASS_VALUES).optional(),
    paymentMethod: z
      .enum(["CASH", "BANK", "CREDIT_CARD", "CREDIT_CARD_PAYMENT", "NONE"])
      .optional(),
    direction: z.enum(["INCOME", "EXPENSE"]).optional(),
    businessId: id.optional(),
    cursor: z.string().regex(/^\d+$/).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();
export type TransactionsQuery = z.infer<typeof transactionsQuerySchema>;

export const netWorthQuerySchema = z
  .object({ from: isoDate.optional(), to: isoDate.optional() })
  .strict();

export const liabilityParamsSchema = z.object({ liabilityKey: key });

export const loanTermsSchema = z
  .object({
    emi: moneyText,
    annualRatePct: z.number().min(0).max(60).nullable().optional(),
  })
  .strict();
export type LoanTermsInput = z.infer<typeof loanTermsSchema>;

export const prepaySchema = z.object({ amount: moneyText }).strict();

export const aliasCreateSchema = z
  .object({ sourceName: z.string().min(1).max(200), categoryId: id })
  .strict();

const pattern = z.string().trim().min(1, "Enter text to look for.").max(100);
const priority = z.number().int().min(0).max(1000);

export const noteRuleCreateSchema = z
  .object({
    pattern,
    class: z.enum(FINANCE_CLASS_VALUES),
    categoryId: id.nullable().optional(),
    priority: priority.optional(),
  })
  .strict();
export type NoteRuleCreateInput = z.infer<typeof noteRuleCreateSchema>;

export const noteRuleUpdateSchema = noteRuleCreateSchema.partial().strict();
export type NoteRuleUpdateInput = z.infer<typeof noteRuleUpdateSchema>;
