import { z } from "zod";

/**
 * F1: a Portkey model-catalog slug, e.g. `@openai-prod/gpt-4o-mini`
 * (`@` + provider slug + `/` + model name). `null` goes back to the default.
 */
export const MODEL_SLUG = /^@[a-z0-9][a-z0-9_-]*\/[A-Za-z0-9][A-Za-z0-9._:\/-]*$/;

export const aiModelSchema = z
  .object({
    model: z
      .string()
      .trim()
      .max(120, "Use 120 characters at most.")
      .regex(MODEL_SLUG, "Use a Portkey model slug, like @openai-prod/gpt-4o-mini.")
      .nullable(),
  })
  .strict();
export type AiModelInput = z.infer<typeof aiModelSchema>;
