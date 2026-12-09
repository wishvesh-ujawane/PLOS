import "server-only";
import webpush from "web-push";
import { env } from "@/lib/env";

/**
 * Web Push (API §10.3): one call per subscription. 201 → sent, 404/410 → the
 * subscription is gone, 429/5xx/network → may succeed later, anything else
 * (e.g. 413) → failed. In tests nothing leaves the process: pushes are
 * captured and a responder can stand in for the push service.
 */
export type PushOutcome = "SENT" | "GONE" | "RETRY" | "FAILED";

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushOptions {
  ttlSeconds: number;
  urgency: "high" | "normal";
  /** Newer replaces older on the device. */
  topic: string;
}

type Responder = (target: PushTarget, payload: string) => number | Promise<number>;

const SEND_TIMEOUT_MS = 10_000;
const captured: Array<{ endpoint: string; payload: string }> = [];
let responder: Responder | null = null;

/** Tests: the push service's status code per call (default 201). */
export function setPushResponder(next: Responder | null): void {
  responder = next;
}

export function capturedPushes(): ReadonlyArray<{ endpoint: string; payload: string }> {
  return captured;
}

export function clearCapturedPushes(): void {
  captured.length = 0;
}

export function pushConfigured(): boolean {
  if (env.NODE_ENV === "test") return true;
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);
}

function classify(statusCode: number): { outcome: PushOutcome; errorCode?: string } {
  if (statusCode >= 200 && statusCode < 300) return { outcome: "SENT" };
  if (statusCode === 404 || statusCode === 410)
    return { outcome: "GONE", errorCode: `HTTP_${statusCode}` };
  if (statusCode === 429 || statusCode >= 500)
    return { outcome: "RETRY", errorCode: `HTTP_${statusCode}` };
  return { outcome: "FAILED", errorCode: `HTTP_${statusCode}` };
}

export async function sendPush(
  target: PushTarget,
  payload: string,
  options: PushOptions,
): Promise<{ outcome: PushOutcome; errorCode?: string }> {
  if (env.NODE_ENV === "test") {
    captured.push({ endpoint: target.endpoint, payload });
    return classify(responder ? await responder(target, payload) : 201);
  }
  if (!pushConfigured()) return { outcome: "FAILED", errorCode: "PUSH_NOT_CONFIGURED" };
  try {
    const res = await webpush.sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      payload,
      {
        vapidDetails: {
          subject: env.VAPID_SUBJECT!,
          publicKey: env.VAPID_PUBLIC_KEY!,
          privateKey: env.VAPID_PRIVATE_KEY!,
        },
        TTL: options.ttlSeconds,
        urgency: options.urgency,
        topic: options.topic,
        timeout: SEND_TIMEOUT_MS,
      },
    );
    return classify(res.statusCode);
  } catch (err) {
    if (err instanceof webpush.WebPushError) return classify(err.statusCode);
    return { outcome: "RETRY", errorCode: "NETWORK" };
  }
}
