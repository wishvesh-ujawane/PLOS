import { describe, expect, it } from "vitest";
import { dummyVerify, hashPassword, passwordProblem, verifyPassword } from "./password";

describe("password policy (ARCHITECTURE §7.1, §7.5 #14)", () => {
  it("requires at least 12 characters", () => {
    expect(passwordProblem("short-pass1")).toBe("Use at least 12 characters.");
    expect(passwordProblem("long-enough-pass")).toBeNull();
  });

  it("rejects common passwords regardless of case, and repeated characters", () => {
    expect(passwordProblem("Password1234")).toMatch(/too common/);
    expect(passwordProblem("QWERTYUIOPAS")).toMatch(/too common/);
    expect(passwordProblem("zzzzzzzzzzzzzz")).toMatch(/too common/);
  });

  it("rejects the email address as the password", () => {
    expect(passwordProblem("owner@example.test", " Owner@Example.test ")).toMatch(/email/);
  });

  it("refuses passwords bcrypt would silently cut", () => {
    expect(passwordProblem("a1".repeat(36))).toBeNull();
    expect(passwordProblem("a1".repeat(37))).toBe("Use at most 72 characters.");
    expect(passwordProblem("é".repeat(37))).toBe("Use at most 72 characters.");
  });
});

describe("hashing", () => {
  it("verifies the right password only, with bcrypt cost 12", async () => {
    const hash = await hashPassword("correct horse battery");
    expect(hash).toMatch(/^\$2[aby]\$12\$/);
    expect(await verifyPassword("correct horse battery", hash)).toBe(true);
    expect(await verifyPassword("wrong horse battery", hash)).toBe(false);
  });

  it("runs a failing comparison for unknown emails", async () => {
    expect(await dummyVerify("anything at all")).toBe(false);
  });
});
