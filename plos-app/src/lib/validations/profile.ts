import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { expectedUpdatedAt } from "./expected-version";

/** About me profile and life events (API §7.3, PRD §7.21). Unknown fields are rejected. */
const id = z.string().min(1);
const longText = z
  .string()
  .trim()
  .max(10_000, "Keep it under 10,000 characters.")
  .transform((v) => v || null)
  .nullable()
  .optional();

export const LIFE_EVENT_KINDS = [
  "FAMILY",
  "HOME",
  "WORK",
  "HEALTH",
  "MONEY",
  "EDUCATION",
  "MOVE",
  "OTHER",
] as const;

export const sectionUpdateSchema = z
  .object({
    summary: longText,
    ownerNotes: longText,
    expectedVersion: z.number().int().min(1),
  })
  .strict();

const lifeEventFields = {
  date: z.string().refine(isIsoDate, "Enter a real date."),
  title: z.string().trim().min(1, "Say what happened.").max(200, "Keep it under 200 characters."),
  kind: z.enum(LIFE_EVENT_KINDS),
  pillarId: id.nullable().optional(),
  notes: z
    .string()
    .trim()
    .max(2000, "Keep it under 2,000 characters.")
    .transform((v) => v || null)
    .nullable()
    .optional(),
};

export const lifeEventCreateSchema = z.object(lifeEventFields).strict();
export const lifeEventUpdateSchema = z
  .object({
    ...lifeEventFields,
    date: lifeEventFields.date.optional(),
    title: lifeEventFields.title.optional(),
    kind: lifeEventFields.kind.optional(),
    expectedUpdatedAt,
  })
  .strict();

export const idParamsSchema = z.object({ id });
export const revisionParamsSchema = z.object({ id, revisionId: id });

export type SectionUpdateInput = z.infer<typeof sectionUpdateSchema>;
export type LifeEventCreateInput = z.infer<typeof lifeEventCreateSchema>;
export type LifeEventUpdateInput = z.infer<typeof lifeEventUpdateSchema>;
