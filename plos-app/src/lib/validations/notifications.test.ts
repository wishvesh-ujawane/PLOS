import { describe, expect, it } from "vitest";
import { subscriptionSchema } from "./notifications";

const browser = {
  endpoint: "https://push.example.test/sub/1",
  keys: { p256dh: "p256dh-1", auth: "auth-1" },
  deviceLabel: "Android · Chrome",
};
const app = {
  kind: "FCM",
  token: "fcm-registration-token:APA91b-made-up_0123456789",
  deviceLabel: "Android app · Test phone",
};

describe("push device registration (API §7.17)", () => {
  it("reads a browser's body, which has no kind, as Web Push", () => {
    expect(subscriptionSchema.parse(browser)).toEqual({ kind: "WEB_PUSH", ...browser });
  });

  it("reads the Android app's token", () => {
    expect(subscriptionSchema.parse(app)).toEqual(app);
  });

  it("rejects a mix of the two, a malformed token and an unknown kind", () => {
    for (const body of [
      { ...app, keys: browser.keys },
      { ...browser, token: app.token },
      { ...app, token: "too-short" },
      { ...app, token: `${app.token} with spaces` },
      { ...app, endpoint: browser.endpoint },
      { ...browser, kind: "APNS" },
      { ...browser, endpoint: "http://push.example.test/sub/1" },
      null,
    ]) {
      expect(subscriptionSchema.safeParse(body).success).toBe(false);
    }
  });
});
