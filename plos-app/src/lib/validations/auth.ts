import { z } from "zod";
import { MOBILE_TOKEN_PREFIX } from "@/lib/mobile-client";

/**
 * Auth request bodies (API §7.1–7.2). Unknown fields are rejected (API §3.1).
 * The password policy itself (length, common list) is checked by the auth
 * service so the messages match ARCHITECTURE §7.1 exactly.
 */
const email = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254);
const password = z.string().min(1, "Enter your password.").max(200, "Use at most 72 characters.");
const name = z.string().trim().min(1).max(50);

export const signUpSchema = z
  .object({ email, password, firstName: name.optional(), lastName: name.optional() })
  .strict();

export const signInSchema = z
  .object({ email, password, callbackUrl: z.string().max(2000).optional() })
  .strict();

/** Android app sign-in (API §8.4): no redirect, so no `callbackUrl`. */
export const mobileSignInSchema = z.object({ email, password }).strict();

/**
 * What the Android app keeps of the sign-in answer (API §8.4). The other owner
 * fields the server sends are dropped: the app reads settings from `/api/me`.
 */
export const mobileSessionSchema = z.object({
  token: z.string().startsWith(MOBILE_TOKEN_PREFIX).max(128),
  expiresAt: z.string().min(1),
  user: z.object({
    id: z.string().min(1),
    email: z.string().min(1),
    firstName: z.string().nullable(),
    lastName: z.string().nullable(),
    theme: z.enum(["SYSTEM", "LIGHT", "DARK"]),
  }),
});

export const forgotSchema = z.object({ email }).strict();

export const resetSchema = z.object({ token: z.string().min(1).max(128), password }).strict();

export const changePasswordSchema = z
  .object({ currentPassword: password, newPassword: password })
  .strict();

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
export type MobileSignInInput = z.infer<typeof mobileSignInSchema>;
export type MobileSession = z.infer<typeof mobileSessionSchema>;
export type ResetInput = z.infer<typeof resetSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
