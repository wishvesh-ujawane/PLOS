import { z } from "zod";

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

export const forgotSchema = z.object({ email }).strict();

export const resetSchema = z.object({ token: z.string().min(1).max(128), password }).strict();

export const changePasswordSchema = z
  .object({ currentPassword: password, newPassword: password })
  .strict();

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
export type MobileSignInInput = z.infer<typeof mobileSignInSchema>;
export type ResetInput = z.infer<typeof resetSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
