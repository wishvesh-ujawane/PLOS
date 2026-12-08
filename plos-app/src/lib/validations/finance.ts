import { z } from "zod";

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
