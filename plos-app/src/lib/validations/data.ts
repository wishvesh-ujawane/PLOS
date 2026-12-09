import { z } from "zod";

/** Data rights and diagnostics (API §7.2, §7.18, §9). */
export const deleteAccountSchema = z
  .object({
    password: z.string().min(1, "Enter your password.").max(200),
    confirmation: z.literal("DELETE", { error: "Type DELETE to confirm." }),
  })
  .strict();
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;

export const aiUsageQuerySchema = z
  .object({
    month: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM.")
      .optional(),
  })
  .strict();

/** Sent by the backup workflow (API §9): only the encrypted file's size. */
export const backupRecordedSchema = z
  .object({ sizeBytes: z.number().int().min(0).max(1e12).optional() })
  .strict();
