import { describe, expect, it } from "vitest";
import { isSupportedClient, mobileBearerToken, parseClientVersion } from "./mobile-client";

const request = (authorization?: string) =>
  new Request("http://localhost:3000/api/tasks", {
    headers: authorization ? { authorization } : {},
  });

describe("mobileBearerToken", () => {
  it("returns only Android session tokens", () => {
    expect(mobileBearerToken(request("Bearer plos_ms_abc"))).toBe("plos_ms_abc");
    expect(mobileBearerToken(request("bearer   plos_ms_abc"))).toBe("plos_ms_abc");
  });

  it("ignores access tokens, the cron secret, other schemes and no header", () => {
    expect(mobileBearerToken(request("Bearer plos_pat_abc_secret"))).toBeNull();
    expect(mobileBearerToken(request("Bearer some-cron-secret"))).toBeNull();
    expect(mobileBearerToken(request("Basic plos_ms_abc"))).toBeNull();
    expect(mobileBearerToken(request("plos_ms_abc"))).toBeNull();
    expect(mobileBearerToken(request("Bearer plos_ms_abc extra"))).toBeNull();
    expect(mobileBearerToken(request())).toBeNull();
  });
});

describe("client version (API §8.4)", () => {
  it("reads android/<versionCode>", () => {
    expect(parseClientVersion("android/1")).toBe(1);
    expect(parseClientVersion(" android/42 ")).toBe(42);
  });

  it("rejects missing and malformed values", () => {
    for (const value of [null, "", "android", "android/", "android/0", "android/-3"]) {
      expect(parseClientVersion(value)).toBeNull();
    }
    for (const value of ["android/1.2", "android/07", "ios/5", "android/5 beta", "5"]) {
      expect(parseClientVersion(value)).toBeNull();
    }
    expect(parseClientVersion("android/1234567890")).toBeNull();
  });

  it("supports the minimum version and newer, nothing older or unknown", () => {
    expect(isSupportedClient("android/5", 5)).toBe(true);
    expect(isSupportedClient("android/6", 5)).toBe(true);
    expect(isSupportedClient("android/4", 5)).toBe(false);
    expect(isSupportedClient(null, 5)).toBe(false);
    expect(isSupportedClient("android/x", 5)).toBe(false);
    expect(isSupportedClient("android/1")).toBe(true);
  });
});
