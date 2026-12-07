import { z } from "zod";

/** POST /api/tokens (API §7.17). MVP scope: IMPORT_PLANNER only. */
export const tokenCreateSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a name.").max(60),
    scopes: z.array(z.literal("IMPORT_PLANNER")).min(1).max(1),
    allowedOrigin: z
      .string()
      .trim()
      .refine((value) => {
        try {
          const url = new URL(value);
          return url.protocol === "https:" && url.origin === value.replace(/\/$/, "");
        } catch {
          return false;
        }
      }, "Enter the site's address, like https://finance.example.com (no path).")
      .transform((value) => new URL(value).origin),
  })
  .strict();

export const tokenParamsSchema = z.object({ id: z.string().min(1) });

export type TokenCreateInput = z.infer<typeof tokenCreateSchema>;
