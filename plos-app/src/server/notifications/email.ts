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

export async function sendEmail(message: EmailMessage): Promise<boolean> {
  if (env.NODE_ENV === "test" || !env.RESEND_API_KEY || !env.EMAIL_FROM) {
    captured.push(message);
    if (env.NODE_ENV === "production") {
      logger.error("email_not_configured", { feature: "email", outcome: "not_sent" });
    }
    return false;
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
    if (error) {
      logger.error("email_failed", { feature: "email", errorCode: error.name, outcome: "failed" });
      return false;
    }
    return true;
  } catch (err) {
    logger.error("email_failed", {
      feature: "email",
      errorCode: err instanceof Error && err.message === "timeout" ? "timeout" : "send_error",
      outcome: "failed",
    });
    return false;
  } finally {
    clearTimeout(timer);
  }
}
