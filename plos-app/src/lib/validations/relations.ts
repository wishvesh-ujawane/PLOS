import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { expectedUpdatedAt } from "./expected-version";

/** People, contacts and key dates (API §7.14, §4). Unknown fields are rejected. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters.`)
    .transform((v) => v || null)
    .nullable()
    .optional();

const isoDate = z.string().refine(isIsoDate, "Enter a real date.");

const personFields = {
  name: z.string().trim().min(1, "Enter a name.").max(200, "Keep it under 200 characters."),
  relationship: optionalText(200),
  city: optionalText(200),
  notes: optionalText(10_000),
  contactEveryDays: z
    .number()
    .int("Use whole days.")
    .min(1, "Use at least 1 day.")
    .max(365, "Use at most 365 days.")
    .nullable()
    .optional(),
};

export const personCreateSchema = z.object(personFields).strict();

export const personUpdateSchema = z
  .object({
    ...personFields,
    name: personFields.name.optional(),
    archived: z.boolean().optional(),
    expectedUpdatedAt,
  })
  .strict();

export const peopleQuerySchema = z
  .object({ archived: z.enum(["true", "false"]).optional() })
  .strict();

export const contactCreateSchema = z
  .object({ contactedOn: isoDate, note: optionalText(500) })
  .strict();

const leadDays = z
  .array(z.number().int().min(0, "Use 0 to 60 days.").max(60, "Use 0 to 60 days."))
  .max(5, "Use at most 5 reminders.")
  .refine((v) => new Set(v).size === v.length, "Each reminder can be used once.");

const keyDateFields = {
  title: z.string().trim().min(1, "Enter a title.").max(200, "Keep it under 200 characters."),
  date: isoDate,
  repeatsYearly: z.boolean().optional(),
  personId: z.string().min(1).nullable().optional(),
  leadDays: leadDays.optional(),
};

export const keyDateCreateSchema = z.object(keyDateFields).strict();

export const keyDateUpdateSchema = z
  .object({
    ...keyDateFields,
    title: keyDateFields.title.optional(),
    date: isoDate.optional(),
    expectedUpdatedAt,
  })
  .strict();

export const upcomingQuerySchema = z.object({ days: z.enum(["14", "30"]).optional() }).strict();

export const idParamsSchema = z.object({ id: z.string().min(1) });

export type PersonCreateInput = z.infer<typeof personCreateSchema>;
export type PersonUpdateInput = z.infer<typeof personUpdateSchema>;
export type ContactCreateInput = z.infer<typeof contactCreateSchema>;
export type KeyDateCreateInput = z.infer<typeof keyDateCreateSchema>;
export type KeyDateUpdateInput = z.infer<typeof keyDateUpdateSchema>;
