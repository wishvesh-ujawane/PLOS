import { z } from "zod";

export const workModeEnum = z.enum(["WFH", "WFO", "SATURDAY", "SUNDAY"]);
export type WorkModeInput = z.infer<typeof workModeEnum>;

export const userUpdateSchema = z.object({
  firstName: z.string().trim().min(1).max(50).optional(),
  lastName: z.string().trim().min(1).max(50).optional(),
  name: z.string().trim().min(1).max(120).optional(),
  image: z.string().url().nullable().optional(),
});
export type UserUpdateInput = z.infer<typeof userUpdateSchema>;

export const workModeUpdateSchema = z.object({
  workMode: workModeEnum,
});
export type WorkModeUpdateInput = z.infer<typeof workModeUpdateSchema>;

// ADL #34 (2026-06-19): per-user AI provider override. `null` means "use server default".
export const aiProviderEnum = z.enum([
  "ollama",
  "gemini",
  "openai",
  "anthropic",
  "groq",
]);
export type AiProviderInput = z.infer<typeof aiProviderEnum>;

export const aiProviderUpdateSchema = z.object({
  aiProvider: aiProviderEnum.nullable(),
});
export type AiProviderUpdateInput = z.infer<typeof aiProviderUpdateSchema>;
