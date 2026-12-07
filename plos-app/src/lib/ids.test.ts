import { describe, expect, it } from "vitest";
import { constantTimeEqual, hmacSha256Hex, randomToken, sha256Hex } from "./ids";

describe("ids", () => {
  it("creates unique URL-safe tokens of 256 bits by default", () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(a);
  });

  it("hashes deterministically", () => {
    expect(sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(hmacSha256Hex("k", "v")).toHaveLength(64);
    expect(hmacSha256Hex("k", "v")).not.toBe(hmacSha256Hex("k2", "v"));
  });

  it("compares strings in constant time, including different lengths", () => {
    expect(constantTimeEqual("secret", "secret")).toBe(true);
    expect(constantTimeEqual("secret", "secreT")).toBe(false);
    expect(constantTimeEqual("secret", "secret-longer")).toBe(false);
    expect(constantTimeEqual("", "")).toBe(true);
  });
});
