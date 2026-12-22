import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { HEALTH_METRICS, METRIC_LIMITS } from "@/lib/health";
import { expectedUpdatedAt } from "./expected-version";

/** Health check-in, medicines and checkups (API §7.13). Unknown fields are rejected. */
const isoDate = z.string().refine(isIsoDate, "Enter a real date.");
const id = z.string().min(1);

function measure(metric: keyof typeof METRIC_LIMITS, message: string, whole = false) {
  const { min, max } = METRIC_LIMITS[metric];
  const base = z.number().min(min, message).max(max, message);
  return (whole ? base.int("Use a whole number.") : base).nullable().optional();
}

const rating = z
  .number()
  .int("Pick 1 to 5.")
  .min(1, "Pick 1 to 5.")
  .max(5, "Pick 1 to 5.")
  .nullable()
  .optional();

export const checkInSchema = z
  .object({
    sleepHours: measure("SLEEP_HOURS", "Use 0 to 24 hours."),
    steps: measure("STEPS", "Use 0 to 100,000 steps.", true),
    workoutMin: measure("WORKOUT_MIN", "Use 0 to 1,440 minutes.", true),
    workoutType: z
      .string()
      .trim()
      .max(40, "Keep it under 40 characters.")
      .transform((v) => v || null)
      .nullable()
      .optional(),
    weightKg: measure("WEIGHT_KG", "Use 20 to 300 kg."),
    waterL: measure("WATER_L", "Use 0 to 15 litres."),
    mood: rating,
    energy: rating,
  })
  .strict();

export const checkInParamsSchema = z.object({ date: isoDate });

export const trendsQuerySchema = z
  .object({
    metric: z.enum(HEALTH_METRICS),
    days: z.enum(["7", "30", "90"]).optional(),
  })
  .strict();

const minutes = z.number().int().min(0, "Use a time of day.").max(1439, "Use a time of day.");

const medicationFields = {
  name: z
    .string()
    .trim()
    .min(1, "Enter the medicine's name.")
    .max(120, "Keep it under 120 characters."),
  dose: z
    .string()
    .trim()
    .min(1, "Enter the dose as prescribed.")
    .max(120, "Keep it under 120 characters."),
  timesMin: z
    .array(minutes)
    .min(1, "Add at least one time.")
    .max(8, "Use at most 8 times a day.")
    .refine((v) => new Set(v).size === v.length, "Each time can be used once."),
  daysOfWeek: z
    .array(z.number().int().min(1).max(7))
    .max(7)
    .refine((v) => new Set(v).size === v.length, "Pick each day once.")
    .optional(),
  startDate: isoDate,
  endDate: isoDate.nullable().optional(),
  active: z.boolean().optional(),
  notes: z
    .string()
    .trim()
    .max(500, "Keep it under 500 characters.")
    .transform((v) => v || null)
    .nullable()
    .optional(),
};

const endAfterStart = (v: { startDate?: string; endDate?: string | null }) =>
  !v.startDate || !v.endDate || v.endDate >= v.startDate;
const END_MESSAGE = { path: ["endDate"], message: "End on or after the start date." };

export const medicationCreateSchema = z
  .object(medicationFields)
  .strict()
  .refine(endAfterStart, END_MESSAGE);

export const medicationUpdateSchema = z
  .object({
    ...medicationFields,
    name: medicationFields.name.optional(),
    dose: medicationFields.dose.optional(),
    timesMin: medicationFields.timesMin.optional(),
    startDate: isoDate.optional(),
    expectedUpdatedAt,
  })
  .strict()
  .refine(endAfterStart, END_MESSAGE);

export const dosesQuerySchema = z.object({ date: isoDate.optional() }).strict();

export const doseSchema = z
  .object({
    scheduledFor: z.string().datetime({ offset: true }),
    status: z.enum(["TAKEN", "SKIPPED"]),
  })
  .strict();

const checkupFields = {
  type: z.string().trim().min(1, "Enter the checkup, e.g. Blood work.").max(80),
  intervalMonths: z
    .number()
    .int("Use whole months.")
    .min(1, "Use 1 to 120 months.")
    .max(120, "Use 1 to 120 months.")
    .nullable()
    .optional(),
  lastDoneOn: isoDate.nullable().optional(),
  nextDueOn: isoDate.nullable().optional(),
  notes: z
    .string()
    .trim()
    .max(500, "Keep it under 500 characters.")
    .transform((v) => v || null)
    .nullable()
    .optional(),
};

export const checkupCreateSchema = z.object(checkupFields).strict();
export const checkupUpdateSchema = z
  .object({ ...checkupFields, type: checkupFields.type.optional(), expectedUpdatedAt })
  .strict();
export const checkupDoneSchema = z.object({ doneOn: isoDate }).strict();

export const idParamsSchema = z.object({ id });

export type CheckInInput = z.infer<typeof checkInSchema>;
export type MedicationCreateInput = z.infer<typeof medicationCreateSchema>;
export type MedicationUpdateInput = z.infer<typeof medicationUpdateSchema>;
export type DoseInput = z.infer<typeof doseSchema>;
export type CheckupCreateInput = z.infer<typeof checkupCreateSchema>;
export type CheckupUpdateInput = z.infer<typeof checkupUpdateSchema>;
