import "server-only";
import { createSign } from "node:crypto";
import { z } from "zod";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import type { NotificationContent } from "@/lib/notifications";
import type { PushOptions, PushOutcome } from "./push";

/**
 * Firebase Cloud Messaging for the Android app (API §10.6): one call per
 * device token, over the HTTP v1 API with `fetch`. The access token comes from
 * a service-account assertion signed here, so no Firebase SDK is needed.
 * 200 → sent, 404 → the token is no longer registered, 429/5xx/network → may
 * succeed later, anything else → failed. In tests nothing leaves the process:
 * messages are captured and a responder can stand in for FCM.
 */
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const ASSERTION_TTL_SECONDS = 3600;
const SEND_TIMEOUT_MS = 10_000;
/** A cached access token is replaced this long before it expires. */
const REFRESH_MARGIN_MS = 60_000;

export interface FcmResult {
  outcome: PushOutcome;
  errorCode?: string;
}

type Responder = (token: string) => number | Promise<number>;

const captured: Array<{ token: string; message: string }> = [];
let responder: Responder | null = null;
let cachedToken: { value: string; expiresAt: number } | null = null;

/** Tests: FCM's status code per call (default 200). */
export function setFcmResponder(next: Responder | null): void {
  responder = next;
}

export function capturedFcm(): ReadonlyArray<{ token: string; message: string }> {
  return captured;
}

export function clearCapturedFcm(): void {
  captured.length = 0;
}

interface FcmConfig {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

function config(): FcmConfig | null {
  const { FCM_PROJECT_ID: projectId, FCM_CLIENT_EMAIL: clientEmail, FCM_PRIVATE_KEY: key } = env;
  if (!projectId || !clientEmail || !key) return null;
  // Hosting dashboards store the PEM on one line, with its line breaks as "\n".
  return { projectId, clientEmail, privateKey: key.replace(/\\n/g, "\n") };
}

const base64url = (value: string) => Buffer.from(value, "utf8").toString("base64url");

/** The signed service-account assertion (RS256) that Google exchanges for an access token. */
export function serviceAccountAssertion(
  clientEmail: string,
  privateKeyPem: string,
  nowSeconds: number,
): string {
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: clientEmail,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: nowSeconds,
      exp: nowSeconds + ASSERTION_TTL_SECONDS,
    }),
  );
  const signature = createSign("RSA-SHA256")
    .update(`${header}.${claims}`)
    .sign(privateKeyPem, "base64url");
  return `${header}.${claims}.${signature}`;
}

/** The message for one device: neutral text, a path inside the app, nothing else. */
export function fcmMessage(token: string, content: NotificationContent, options: PushOptions) {
  return {
    token,
    notification: { title: content.title, body: content.body },
    data: { url: content.path },
    android: {
      ttl: `${options.ttlSeconds}s`,
      priority: options.urgency === "high" ? "HIGH" : "NORMAL",
      // Newer replaces older on the device.
      collapse_key: options.topic,
    },
  };
}

export function classifyFcm(statusCode: number): FcmResult {
  if (statusCode >= 200 && statusCode < 300) return { outcome: "SENT" };
  if (statusCode === 404) return { outcome: "GONE", errorCode: "HTTP_404" };
  if (statusCode === 429 || statusCode >= 500) {
    return { outcome: "RETRY", errorCode: `HTTP_${statusCode}` };
  }
  return { outcome: "FAILED", errorCode: `HTTP_${statusCode}` };
}

const tokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
});

/** A Google access token for FCM, cached in memory until shortly before it expires. */
async function accessToken(cfg: FcmConfig, now: number): Promise<string | FcmResult> {
  if (cachedToken && cachedToken.expiresAt - REFRESH_MARGIN_MS > now) return cachedToken.value;

  let assertion: string;
  try {
    assertion = serviceAccountAssertion(cfg.clientEmail, cfg.privateKey, Math.floor(now / 1000));
  } catch (err) {
    // The stored key isn't a usable PEM. Name only: the message can quote the key.
    logger.error("fcm_key_invalid", { outcome: err instanceof Error ? err.name : typeof err });
    return { outcome: "FAILED", errorCode: "FCM_KEY_INVALID" };
  }

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });
  if (res.status === 429 || res.status >= 500) {
    return { outcome: "RETRY", errorCode: `FCM_AUTH_${res.status}` };
  }
  const parsed = res.ok ? tokenResponseSchema.safeParse(await res.json()) : null;
  if (!parsed?.success) return { outcome: "FAILED", errorCode: `FCM_AUTH_${res.status}` };

  cachedToken = {
    value: parsed.data.access_token,
    expiresAt: now + parsed.data.expires_in * 1000,
  };
  return cachedToken.value;
}

export async function sendFcm(
  token: string,
  content: NotificationContent,
  options: PushOptions,
): Promise<FcmResult> {
  const message = fcmMessage(token, content, options);
  if (env.NODE_ENV === "test") {
    captured.push({ token, message: JSON.stringify(message) });
    return classifyFcm(responder ? await responder(token) : 200);
  }
  const cfg = config();
  if (!cfg) return { outcome: "FAILED", errorCode: "PUSH_NOT_CONFIGURED" };
  try {
    const bearer = await accessToken(cfg, Date.now());
    if (typeof bearer !== "string") return bearer;
    const res = await fetch(
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/messages:send`,
      {
        method: "POST",
        headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
        body: JSON.stringify({ message }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      },
    );
    // A rejected access token is dropped, so the next send asks for a new one.
    if (res.status === 401) cachedToken = null;
    return classifyFcm(res.status);
  } catch {
    // Timeout or connection failure: a later tick may get through.
    return { outcome: "RETRY", errorCode: "NETWORK" };
  }
}
