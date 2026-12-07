import { z } from "zod";

/** Request bodies for pillars (API §7.3). Unknown fields are rejected. */
const statusText = z.string().max(500).nullable().optional();

export const pillarUpdateSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a name.").max(40).optional(),
    icon: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Choose an icon from the list.")
      .max(40)
      .optional(),
    nowText: statusText,
    targetText: statusText,
    nextText: statusText,
    expectedUpdatedAt: z.string().datetime().optional(),
  })
  .strict();

export const pillarReorderSchema = z.object({ ids: z.array(z.string().min(1)).length(8) }).strict();

export const pillarParamsSchema = z.object({ id: z.string().min(1) });

export type PillarUpdateInput = z.infer<typeof pillarUpdateSchema>;
