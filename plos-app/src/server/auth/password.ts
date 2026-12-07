import "server-only";
import bcrypt from "bcryptjs";
import { randomToken } from "@/lib/ids";

/** Password rules (ARCHITECTURE §7.1). */
export const PASSWORD_MIN_LENGTH = 12;
/** bcrypt only uses the first 72 bytes; longer passwords are refused, not silently cut. */
export const PASSWORD_MAX_BYTES = 72;
const BCRYPT_COST = 12;

/** A short list of common passwords that meet the length rule (lower-cased). */
const COMMON_PASSWORDS = new Set([
  "123456789012",
  "1234567890123",
  "12345678901234",
  "123456789abc",
  "000000000000",
  "111111111111",
  "aaaaaaaaaaaa",
  "abcdefghijkl",
  "abcd1234abcd",
  "password1234",
  "password12345",
  "password123!",
  "passwordpassword",
  "passw0rd1234",
  "p@ssw0rd1234",
  "qwertyuiopas",
  "qwerty123456",
  "qwertyqwerty",
  "1q2w3e4r5t6y",
  "1qaz2wsx3edc",
  "iloveyou1234",
  "letmein12345",
  "welcome12345",
  "welcome@1234",
  "admin1234567",
  "administrator",
  "changeme1234",
  "monkey123456",
  "football1234",
  "baseball1234",
  "sunshine1234",
  "princess1234",
  "trustno1trustno1",
  "india1234567",
  "india@123456",
  "plos12345678",
  "plospassword",
]);

/** Returns a user-facing problem with the password, or `null` when it's acceptable. */
export function passwordProblem(password: string, email?: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (Buffer.byteLength(password, "utf8") > PASSWORD_MAX_BYTES) {
    return `Use at most ${PASSWORD_MAX_BYTES} characters.`;
  }
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower) || /^(.)\1+$/.test(password)) {
    return "This password is too common. Choose another.";
  }
  if (email && lower === email.trim().toLowerCase()) {
    return "Don't use your email address as the password.";
  }
  return null;
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

// Computed when the module loads, so the first unknown-email sign-in isn't slower.
const dummyHash: Promise<string> = bcrypt.hash(randomToken(), BCRYPT_COST);

/**
 * Runs a bcrypt comparison that always fails, so an unknown email takes about
 * as long as a wrong password (ARCHITECTURE §7.5 #5).
 */
export async function dummyVerify(password: string): Promise<false> {
  await bcrypt.compare(password, await dummyHash);
  return false;
}
