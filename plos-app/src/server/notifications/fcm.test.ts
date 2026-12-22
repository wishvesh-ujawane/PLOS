import { createVerify, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { contentFor } from "@/lib/notifications";
import { classifyFcm, fcmMessage, serviceAccountAssertion } from "./fcm";

describe("service-account assertion (API §10.6)", () => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const NOW = 1_797_000_000;
  const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

  it("is an RS256 token for the messaging scope, valid for an hour, signed by the key", () => {
    const [header, claims, signature] = serviceAccountAssertion(
      "sender@example.test",
      pem,
      NOW,
    ).split(".") as [string, string, string];

    expect(decode(header)).toEqual({ alg: "RS256", typ: "JWT" });
    expect(decode(claims)).toEqual({
      iss: "sender@example.test",
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: NOW,
      exp: NOW + 3600,
    });
    const verified = createVerify("RSA-SHA256")
      .update(`${header}.${claims}`)
      .verify(publicKey, signature, "base64url");
    expect(verified).toBe(true);
  });

  it("throws on a key that isn't a PEM", () => {
    expect(() => serviceAccountAssertion("sender@example.test", "not a key", NOW)).toThrow();
  });
});

describe("FCM message (FR-NOT-03)", () => {
  it("carries the neutral text, a path, and nothing personal", () => {
    const message = fcmMessage("device-token", contentFor("APPROVALS_WAITING"), {
      ttlSeconds: 14_400,
      urgency: "normal",
      topic: "approvals-waiting",
    });
    expect(message).toEqual({
      token: "device-token",
      notification: {
        title: "Waiting for you",
        body: "Some suggestions are waiting for your decision.",
      },
      data: { url: "/approvals" },
      android: { ttl: "14400s", priority: "NORMAL", collapse_key: "approvals-waiting" },
    });
  });

  it("marks urgent sends as high priority", () => {
    const options = { ttlSeconds: 3600, urgency: "high" as const, topic: "test" };
    expect(fcmMessage("t", contentFor("TEST"), options).android.priority).toBe("HIGH");
  });
});

describe("FCM responses", () => {
  it("maps status codes to outcomes", () => {
    expect(classifyFcm(200)).toEqual({ outcome: "SENT" });
    expect(classifyFcm(404)).toEqual({ outcome: "GONE", errorCode: "HTTP_404" });
    expect(classifyFcm(429)).toEqual({ outcome: "RETRY", errorCode: "HTTP_429" });
    expect(classifyFcm(503)).toEqual({ outcome: "RETRY", errorCode: "HTTP_503" });
    expect(classifyFcm(400)).toEqual({ outcome: "FAILED", errorCode: "HTTP_400" });
    expect(classifyFcm(403)).toEqual({ outcome: "FAILED", errorCode: "HTTP_403" });
  });
});
