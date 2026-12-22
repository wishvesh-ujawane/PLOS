import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { expectedUpdatedAt } from "./expected-version";

/** Focus, visions and uploads (API §7.4, §4). Unknown fields are rejected. */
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

const focusText = z
  .string()
  .trim()
  .min(1, "Write your focus.")
  .max(500, "Keep it under 500 characters.");

export const focusCreateSchema = z
  .object({ text: focusText, why: optionalText(2000), startDate: isoDate })
  .strict();

export const focusUpdateSchema = z
  .object({
    text: focusText.optional(),
    why: optionalText(2000),
    status: z.enum(["ACTIVE", "COMPLETED", "ABANDONED"]).optional(),
  })
  .strict();

const visionFields = {
  title: z.string().trim().min(1, "Enter a title.").max(200, "Keep it under 200 characters."),
  icon: optionalText(16),
  imagePath: z.string().min(1).max(300).nullable().optional(),
  targetDate: isoDate.nullable().optional(),
};

export const visionCreateSchema = z.object(visionFields).strict();

export const visionUpdateSchema = z
  .object({
    ...visionFields,
    title: visionFields.title.optional(),
    archived: z.boolean().optional(),
    expectedUpdatedAt,
  })
  .strict();

export const visionReorderSchema = z.object({ ids: z.array(id).min(1).max(100) }).strict();

export const uploadSignSchema = z
  .object({
    kind: z.literal("VISION_IMAGE"),
    contentType: z.string().min(1).max(100),
    sizeBytes: z.number().int().positive(),
  })
  .strict();

export const idParamsSchema = z.object({ id });

export type FocusCreateInput = z.infer<typeof focusCreateSchema>;
export type FocusUpdateInput = z.infer<typeof focusUpdateSchema>;
export type VisionCreateInput = z.infer<typeof visionCreateSchema>;
export type VisionUpdateInput = z.infer<typeof visionUpdateSchema>;
export type UploadSignInput = z.infer<typeof uploadSignSchema>;
