import "server-only";
import { Resend } from "resend";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

/**
 * Minimal email sender (API §10.2). Content goes only to the owner and stays
 * neutral (no amounts, health values or other people's details). Without a
 * Resend key, or in tests, messages are captured in memory and not sent.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /** Sent as Resend's `Idempotency-Key` so a retry never sends twice. */
  idempotencyKey?: string;
}

const SEND_TIMEOUT_MS = 10_000;
const captured: EmailMessage[] = [];

/** Messages captured instead of sent (tests and unconfigured environments). */
export function capturedEmails(): readonly EmailMessage[] {
  return captured;
}

export function clearCapturedEmails(): void {
  captured.length = 0;
}

export type EmailOutcome = { outcome: "SENT" | "RETRY" | "FAILED"; errorCode?: string };

let responder: ((message: EmailMessage) => EmailOutcome) | null = null;

/** Tests: what Resend "answers" for captured messages (default: sent). */
export function setEmailResponder(next: ((message: EmailMessage) => EmailOutcome) | null): void {
  responder = next;
}

/** Whether Resend is set up (System health, F10). */
export function emailConfigured(): boolean {
  return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
}

/**
 * Sends with an outcome the dispatcher can act on (API §10.2): a timeout,
 * 429 or 5xx may succeed on a later tick; other 4xx won't. Captured messages
 * (tests, local without a key) count as sent; a hosted server without a key fails.
 */
export async function deliverEmail(message: EmailMessage): Promise<EmailOutcome> {
  if (env.NODE_ENV === "test" || !env.RESEND_API_KEY || !env.EMAIL_FROM) {
    captured.push(message);
    if (env.NODE_ENV === "production") {
      logger.error("email_not_configured", { feature: "email", outcome: "not_sent" });
      return { outcome: "FAILED", errorCode: "EMAIL_NOT_CONFIGURED" };
    }
    return env.NODE_ENV === "test" && responder ? responder(message) : { outcome: "SENT" };
  }

  const resend = new Resend(env.RESEND_API_KEY);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), SEND_TIMEOUT_MS);
  });
  try {
    const { error } = await Promise.race([
      resend.emails.send(
        {
          from: env.EMAIL_FROM,
          to: message.to,
          subject: message.subject,
          text: message.text,
          ...(message.html ? { html: message.html } : {}),
        },
        message.idempotencyKey ? { idempotencyKey: message.idempotencyKey } : undefined,
      ),
      timeout,
    ]);
    if (!error) return { outcome: "SENT" };
    const status = (error as { statusCode?: number | null }).statusCode ?? 0;
    logger.error("email_failed", { feature: "email", errorCode: error.name, outcome: "failed" });
    const retry = status === 429 || status >= 500 || status === 0;
    return { outcome: retry ? "RETRY" : "FAILED", errorCode: error.name };
  } catch (err) {
    const errorCode = err instanceof Error && err.message === "timeout" ? "timeout" : "send_error";
    logger.error("email_failed", { feature: "email", errorCode, outcome: "failed" });
    return { outcome: "RETRY", errorCode };
  } finally {
    clearTimeout(timer);
  }
}

/** Password reset and other one-off mail: true only when Resend accepted it. */
export async function sendEmail(message: EmailMessage): Promise<boolean> {
  if (env.NODE_ENV === "test" || !env.RESEND_API_KEY || !env.EMAIL_FROM) {
    captured.push(message);
    if (env.NODE_ENV === "production") {
      logger.error("email_not_configured", { feature: "email", outcome: "not_sent" });
    }
    return false;
  }
  return (await deliverEmail(message)).outcome === "SENT";
}
