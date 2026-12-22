import "server-only";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { randomToken, sha256Hex } from "@/lib/ids";
import { logger } from "@/lib/logger";
import { safeRedirectPath } from "@/lib/redirect";
import type {
  ChangePasswordInput,
  MobileSignInInput,
  ResetInput,
  SignInInput,
  SignUpInput,
} from "@/lib/validations/auth";
import { deactivateApps } from "@/server/notifications/devices";
import { sendEmail } from "@/server/notifications/email";
import { ensureNotificationDefaults } from "@/server/notifications/prefs";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { publicUserSelect, toPublicUser, type PublicUser } from "@/server/user/public-user";
import { dummyVerify, hashPassword, passwordProblem, verifyPassword } from "./password";
import { consumeRateLimit, rateLimitKey, releaseRateLimit, type RateLimitRule } from "./rate-limit";
import type { ClientInfo } from "./require";
import {
  createMobileSession,
  createSession,
  deleteSessionByToken,
  deleteUserSessions,
  type NewSession,
} from "./session";

/**
 * Owner authentication (ARCHITECTURE §7.1 and §7.5, API §7.1–7.2, §11).
 * Every flow is rate-limited here so the limits are tested with the flows.
 */
export interface AuthResult {
  user: PublicUser;
  session: NewSession;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const RESET_TTL_MS = 30 * 60 * 1000;
/** Arbitrary constant for the sign-up advisory lock. */
const SIGN_UP_LOCK = 7_240_001;
/** Where a new owner goes: the first-run wizard (PRD FR-ONB-01, ARCHITECTURE §7.5 check 1). */
export const AFTER_SIGN_UP_PATH = "/onboarding";

const INVALID_CREDENTIALS = "Email or password is incorrect.";
const EXPIRED_LINK = "This link has expired. Request a new one.";

export const authRules = {
  /** Sign-in, sign-up and reset combined, per IP: 20 / 15 min. */
  ip: (ip: string): RateLimitRule => ({
    key: rateLimitKey("auth:ip", { hash: ip }),
    limit: 20,
    windowSeconds: 15 * MINUTE,
  }),
  /** Failed sign-ins per (email, IP): 5 / 15 min. */
  signInFailures: (email: string, ip: string): RateLimitRule => ({
    key: rateLimitKey("signin:fail", { hash: email }, sha256Hex(ip)),
    limit: 5,
    windowSeconds: 15 * MINUTE,
  }),
  forgotEmail: (email: string): RateLimitRule => ({
    key: rateLimitKey("forgot:email", { hash: email }),
    limit: 3,
    windowSeconds: HOUR,
  }),
  forgotIp: (ip: string): RateLimitRule => ({
    key: rateLimitKey("forgot:ip", { hash: ip }),
    limit: 10,
    windowSeconds: HOUR,
  }),
  changePassword: (userId: string): RateLimitRule => ({
    key: rateLimitKey("password:user", userId),
    limit: 5,
    windowSeconds: HOUR,
  }),
};

function assertPassword(password: string, email: string | undefined, field: string): void {
  const problem = passwordProblem(password, email);
  if (problem) throw new AppError("VALIDATION_FAILED", undefined, { fields: { [field]: problem } });
}

const ALREADY_SET_UP = "PLOS already has an owner. Sign in instead.";

/** Creates the owner account. Allowed only while there are no users (PRD D3). */
export async function signUp(input: SignUpInput, client: ClientInfo): Promise<AuthResult> {
  await consumeRateLimit(authRules.ip(client.ip));
  if ((await prisma.user.count()) > 0) throw new AppError("FORBIDDEN", ALREADY_SET_UP);
  assertPassword(input.password, input.email, "password");
  const passwordHash = await hashPassword(input.password);

  // The advisory lock serialises concurrent sign-ups, so exactly one can see 0 users (§7.5 #3).
  const user = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SIGN_UP_LOCK})`;
    if ((await tx.user.count()) > 0) throw new AppError("FORBIDDEN", ALREADY_SET_UP);
    const created = await tx.user.create({
      data: {
        email: input.email,
        passwordHash,
        firstName: input.firstName ?? null,
        lastName: input.lastName ?? null,
      },
      select: publicUserSelect,
    });
    // First-run data (DATABASE §17.2): the 8 pillars and notification preferences.
    await ensureDefaultPillars(tx, created.id);
    await ensureNotificationDefaults(tx, created.id);
    return created;
  });

  const session = await createSession(user.id, client.userAgent);
  return { user: toPublicUser(user), session };
}

/** True while nobody has signed up yet (the login page shows the sign-up tab only then). */
export async function signUpOpen(): Promise<boolean> {
  return (await prisma.user.count()) === 0;
}

/**
 * Checks an email and password with the sign-in rate limits. The web and the
 * Android app share it, so they share one failure counter (API §11).
 */
async function verifyCredentials(input: { email: string; password: string }, client: ClientInfo) {
  await consumeRateLimit(authRules.ip(client.ip));
  // Counted before the password check (atomic), released on success: concurrent
  // guesses can't get past the 5-failure limit (ARCHITECTURE §7.5 #6).
  const failures = authRules.signInFailures(input.email, client.ip);
  await consumeRateLimit(failures);

  const row = await prisma.user.findUnique({
    where: { email: input.email },
    select: { ...publicUserSelect, passwordHash: true },
  });
  const valid = row
    ? await verifyPassword(input.password, row.passwordHash)
    : await dummyVerify(input.password);

  if (!row || !valid) throw new AppError("UNAUTHENTICATED", INVALID_CREDENTIALS);
  await releaseRateLimit(failures);
  return row;
}

export async function signIn(
  input: SignInInput,
  client: ClientInfo,
): Promise<AuthResult & { redirectTo: string }> {
  const row = await verifyCredentials(input, client);
  const session = await createSession(row.id, client.userAgent);
  return { user: toPublicUser(row), session, redirectTo: safeRedirectPath(input.callbackUrl) };
}

/** Android app sign-in (API §8.4): a `MOBILE` session whose token is returned once. */
export async function signInMobile(
  input: MobileSignInInput,
  client: ClientInfo,
): Promise<AuthResult> {
  const row = await verifyCredentials(input, client);
  const session = await createMobileSession(row.id, client.userAgent);
  return { user: toPublicUser(row), session };
}

/** Ends the session. Signing out the Android app also ends its reminders, so email takes over. */
export async function signOut(token: string | undefined): Promise<void> {
  const session = await deleteSessionByToken(token);
  if (session?.kind === "MOBILE") await deactivateApps(prisma, session.userId);
}

/** Runs work after the response is sent (`after()` in a route handler). */
export type Defer = (task: () => Promise<void>) => Promise<void>;
const runNow: Defer = (task) => task();

/**
 * Emails a single-use reset link if the account exists. Only the rate limits run
 * before the response; the lookup, token and email run through `defer`, so the
 * answer and its timing are the same whether or not the account exists (§7.5 #11).
 * `appUrl` is `null` when production has no `APP_URL`: then nothing is sent.
 */
export async function requestPasswordReset(
  email: string,
  client: ClientInfo,
  appUrl: string | null,
  defer: Defer = runNow,
): Promise<void> {
  await consumeRateLimit(authRules.forgotIp(client.ip));
  await consumeRateLimit(authRules.forgotEmail(email));
  await defer(() => sendResetLink(email, appUrl));
}

async function sendResetLink(email: string, appUrl: string | null): Promise<void> {
  if (!appUrl) {
    logger.error("app_url_missing", { feature: "password_reset", outcome: "not_sent" });
    return;
  }
  const now = new Date();
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) return;

  const token = randomToken(32);
  const row = await prisma.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash: sha256Hex(token),
      expiresAt: new Date(now.getTime() + RESET_TTL_MS),
    },
    select: { id: true },
  });

  const link = `${appUrl.replace(/\/$/, "")}/reset?token=${encodeURIComponent(token)}`;
  await sendEmail({
    to: email,
    subject: "Reset your PLOS password",
    text: [
      "Someone asked to reset the password for your PLOS account.",
      "",
      `Set a new password: ${link}`,
      "",
      "The link works once and expires in 30 minutes. If you didn't ask for this, ignore this email; your password stays the same.",
    ].join("\n"),
    idempotencyKey: `password-reset/${row.id}`,
  });
}

/** Sets a new password from a reset link, ends every session and starts a new one. */
export async function resetPassword(
  input: ResetInput,
  client: ClientInfo,
  now = new Date(),
): Promise<AuthResult> {
  await consumeRateLimit(authRules.ip(client.ip));
  const expired = () =>
    new AppError("VALIDATION_FAILED", EXPIRED_LINK, { fields: { token: EXPIRED_LINK } });

  const tokenRow = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: sha256Hex(input.token) },
    select: {
      id: true,
      userId: true,
      expiresAt: true,
      usedAt: true,
      user: { select: { email: true } },
    },
  });
  if (!tokenRow || tokenRow.usedAt || tokenRow.expiresAt.getTime() <= now.getTime()) {
    throw expired();
  }
  assertPassword(input.password, tokenRow.user.email, "password");
  const passwordHash = await hashPassword(input.password);

  const user = await prisma.$transaction(async (tx) => {
    const claimed = await tx.passwordResetToken.updateMany({
      where: { id: tokenRow.id, usedAt: null },
      data: { usedAt: now },
    });
    if (claimed.count !== 1) throw expired();
    // Any other link already emailed stops working too.
    await tx.passwordResetToken.deleteMany({
      where: { userId: tokenRow.userId, id: { not: tokenRow.id } },
    });
    await tx.session.deleteMany({ where: { userId: tokenRow.userId } });
    await deactivateApps(tx, tokenRow.userId);
    return tx.user.update({
      where: { id: tokenRow.userId },
      data: { passwordHash },
      select: publicUserSelect,
    });
  });

  const session = await createSession(user.id, client.userAgent);
  return { user: toPublicUser(user), session };
}

/** Changes the password and signs out every other device (API §7.2). */
export async function changePassword(
  userId: string,
  currentSessionId: string,
  input: ChangePasswordInput,
): Promise<void> {
  await consumeRateLimit(authRules.changePassword(userId));
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, passwordHash: true },
  });
  if (!user || !(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw new AppError("VALIDATION_FAILED", undefined, {
      fields: { currentPassword: "The current password is wrong." },
    });
  }
  assertPassword(input.newPassword, user.email, "newPassword");
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(input.newPassword) },
    }),
    // A reset link emailed before the change must not undo it.
    prisma.passwordResetToken.deleteMany({ where: { userId } }),
    deactivateApps(prisma, userId),
  ]);
  await deleteUserSessions(userId, currentSessionId);
}
