import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { BUSINESS_STAGES, BUSINESS_STATUSES, BUSINESS_TYPES, isValidSlug } from "@/lib/businesses";
import { isMonday } from "@/lib/reviews";
import { expectedUpdatedAt } from "./expected-version";

/** Businesses, checklists and KPIs (API §7.12). Unknown fields are rejected. */
const id = z.string().min(1);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters.`)
    .transform((v) => v || null)
    .nullable()
    .optional();

const name = z.string().trim().min(1, "Enter a name.").max(120, "Keep it under 120 characters.");
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .refine(isValidSlug, "Use 2 to 40 lower-case letters, numbers or dashes.");
const moneyText = z
  .string()
  .trim()
  .regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter an amount like 50000 or 50000.50.");
const url = z
  .string()
  .trim()
  .max(500, "Keep it under 500 characters.")
  .refine(
    (v) => v === "" || /^https?:\/\/\S+$/i.test(v),
    "Enter a web address starting with https://.",
  )
  .transform((v) => v || null)
  .nullable()
  .optional();
const kpiNumber = z
  .number()
  .min(0, "Use 0 or more.")
  .max(999_999_999_999, "That number is too large.")
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Use at most 2 decimal places.");

const businessFields = {
  name,
  slug,
  url,
  type: z.enum(BUSINESS_TYPES),
  pitch: optionalText(200),
  northStarKpiId: id.nullable().optional(),
  revenueTarget: moneyText.nullable().optional(),
  status: z.enum(BUSINESS_STATUSES).optional(),
};

export const businessCreateSchema = z.object(businessFields).strict();

export const businessUpdateSchema = z
  .object({
    ...businessFields,
    name: name.optional(),
    slug: slug.optional(),
    type: businessFields.type.optional(),
    archived: z.boolean().optional(),
    expectedUpdatedAt,
  })
  .strict();

export const stageSchema = z.object({ stage: z.enum(BUSINESS_STAGES) }).strict();

const checklistText = z
  .string()
  .trim()
  .min(1, "Enter the step.")
  .max(200, "Keep it under 200 characters.");

export const checklistCreateSchema = z
  .object({
    stage: z.enum(BUSINESS_STAGES),
    text: checklistText,
    done: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(1000).optional(),
  })
  .strict();

export const checklistUpdateSchema = z
  .object({
    text: checklistText.optional(),
    done: z.boolean().optional(),
    sortOrder: z.number().int().min(0).max(1000).optional(),
  })
  .strict();

const kpiFields = {
  name: z.string().trim().min(1, "Enter a name.").max(60, "Keep it under 60 characters."),
  unit: z
    .string()
    .trim()
    .min(1, "Enter a unit, e.g. users or ₹.")
    .max(20, "Keep it under 20 characters."),
  target: kpiNumber.nullable().optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
};

export const kpiCreateSchema = z.object(kpiFields).strict();

export const kpiUpdateSchema = z
  .object({
    ...kpiFields,
    name: kpiFields.name.optional(),
    unit: kpiFields.unit.optional(),
    archived: z.boolean().optional(),
    expectedUpdatedAt,
  })
  .strict();

export const kpiEntrySchema = z.object({ value: kpiNumber }).strict();

export const kpiEntryParamsSchema = z.object({
  id,
  weekStart: z.string().refine(isMonday, "Use the Monday the week starts on."),
});

export const kpiEntriesQuerySchema = z
  .object({
    from: z.string().refine(isIsoDate, "Enter a real date.").optional(),
    to: z.string().refine(isIsoDate, "Enter a real date.").optional(),
  })
  .strict();

export const idParamsSchema = z.object({ id });

export const businessesQuerySchema = z
  .object({ archived: z.enum(["true", "false"]).optional() })
  .strict();

export type BusinessCreateInput = z.infer<typeof businessCreateSchema>;
export type BusinessUpdateInput = z.infer<typeof businessUpdateSchema>;
export type ChecklistCreateInput = z.infer<typeof checklistCreateSchema>;
export type ChecklistUpdateInput = z.infer<typeof checklistUpdateSchema>;
export type KpiCreateInput = z.infer<typeof kpiCreateSchema>;
export type KpiUpdateInput = z.infer<typeof kpiUpdateSchema>;
