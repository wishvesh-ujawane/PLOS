import { z } from "zod";

export const workModeEnum = z.enum(["WFH", "WFO", "SATURDAY", "SUNDAY"]);
export type WorkModeInput = z.infer<typeof workModeEnum>;

/** ISO weekday (1 = Monday … 7 = Sunday) to work mode (DATABASE §5.1). */
export const weekdayWorkModesSchema = z
  .object({
    "1": workModeEnum,
    "2": workModeEnum,
    "3": workModeEnum,
    "4": workModeEnum,
    "5": workModeEnum,
    "6": workModeEnum,
    "7": workModeEnum,
  })
  .strict();

const minuteOfDay = z.number().int().min(0).max(1440);
const optionalName = z.string().trim().max(50).nullable().optional();

/** PATCH /api/me (API §7.2). Every field optional; unknown fields rejected. */
export const meUpdateSchema = z
  .object({
    firstName: optionalName,
    lastName: optionalName,
    theme: z.enum(["SYSTEM", "LIGHT", "DARK"]).optional(),
    quietStartMin: minuteOfDay.optional(),
    quietEndMin: minuteOfDay.optional(),
    aiLearnFromJournal: z.boolean().optional(),
    secondIncomeTarget: z
      .string()
      .regex(/^\d{1,10}(\.\d{1,2})?$/, "Enter an amount like 25000 or 25000.50.")
      .nullable()
      .optional(),
    workModeByWeekday: weekdayWorkModesSchema.optional(),
  })
  .strict();
export type MeUpdateInput = z.infer<typeof meUpdateSchema>;

export const workModeUpdateSchema = z.object({
  workMode: workModeEnum,
});
export type WorkModeUpdateInput = z.infer<typeof workModeUpdateSchema>;

// ADL #34 (2026-06-19): per-user AI provider override. `null` means "use server default".
export const aiProviderEnum = z.enum(["ollama", "gemini", "openai", "anthropic", "groq"]);
export type AiProviderInput = z.infer<typeof aiProviderEnum>;

export const aiProviderUpdateSchema = z.object({
  aiProvider: aiProviderEnum.nullable(),
});
export type AiProviderUpdateInput = z.infer<typeof aiProviderUpdateSchema>;
