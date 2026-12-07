import { z } from "zod";

/** Nudges (API §7.3). */
export const nudgesQuerySchema = z
  .object({ limit: z.coerce.number().int().min(1).max(50).optional() })
  .strict();

export const nudgeParamsSchema = z.object({ id: z.string().min(1) });
