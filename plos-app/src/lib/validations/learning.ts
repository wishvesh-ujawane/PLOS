import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { LEARNING_STATUSES, LEARNING_TYPES, VOUCHER_CURRENCIES } from "@/lib/learning";
import { expectedUpdatedAt } from "./expected-version";

/** Learning items (API §7.14, §4). Unknown fields are rejected. */
const id = z.string().min(1);
const isoDate = z.string().refine(isIsoDate, "Enter a real date.");
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max.toLocaleString("en-IN")} characters.`)
    .transform((v) => v || null)
    .nullable()
    .optional();
const units = z
  .number()
  .int("Use a whole number.")
  .min(0, "Use 0 or more.")
  .max(1_000_000, "That number is too large.")
  .nullable()
  .optional();

export const LearningTypeEnum = z.enum(LEARNING_TYPES);
export const LearningStatusEnum = z.enum(LEARNING_STATUSES);

const learningFields = {
  title: z.string().trim().min(1, "Enter a title.").max(200, "Keep it under 200 characters."),
  type: LearningTypeEnum.optional(),
  status: LearningStatusEnum.optional(),
  pillarId: id.nullable().optional(),
  provider: optionalText(120),
  url: z
    .string()
    .trim()
    .max(2000)
    .refine((v) => v === "" || /^https?:\/\//i.test(v), "Use a web address starting with https://")
    .transform((v) => v || null)
    .nullable()
    .optional(),
  notes: optionalText(10_000),
  level: optionalText(40),
  progress: z.number().int().min(0, "Use 0 to 100.").max(100, "Use 0 to 100.").optional(),
  totalUnits: units,
  doneUnits: units,
  startedOn: isoDate.nullable().optional(),
  completedOn: isoDate.nullable().optional(),
  examDate: isoDate.nullable().optional(),
  /** Money string with up to 2 decimals (API §3). */
  voucherValue: z
    .string()
    .regex(/^\d{1,8}(\.\d{1,2})?$/, "Enter an amount like 150 or 150.50.")
    .nullable()
    .optional(),
  voucherCurrency: z.enum(VOUCHER_CURRENCIES).nullable().optional(),
  voucherExpiresOn: isoDate.nullable().optional(),
};

export const learningCreateSchema = z.object(learningFields).strict();

export const learningUpdateSchema = z
  .object({
    ...learningFields,
    title: learningFields.title.optional(),
    archived: z.boolean().optional(),
    expectedUpdatedAt,
  })
  .strict();

export const learningQuerySchema = z
  .object({
    status: LearningStatusEnum.optional(),
    pillarId: id.optional(),
    includeArchived: z.enum(["true", "false"]).optional(),
  })
  .strict();

export const learningParamsSchema = z.object({ id });

export type LearningCreateInput = z.infer<typeof learningCreateSchema>;
export type LearningUpdateInput = z.infer<typeof learningUpdateSchema>;
export type LearningType = z.infer<typeof LearningTypeEnum>;
export type LearningStatus = z.infer<typeof LearningStatusEnum>;
