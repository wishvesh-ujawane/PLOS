import { describe, expect, it } from "vitest";
import { parseServerEnv } from "./env";

const valid = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  NEXTAUTH_SECRET: "a-secret-of-sixteen+",
};

describe("parseServerEnv", () => {
  it("accepts the minimum configuration and applies defaults", () => {
    const env = parseServerEnv(valid);
    expect(env.NODE_ENV).toBe("development");
    expect(env.CRON_SECRET).toBeUndefined();
  });

  it("treats blank values as unset", () => {
    expect(parseServerEnv({ ...valid, APP_URL: "", CRON_SECRET: "  " }).APP_URL).toBeUndefined();
  });

  it("lists the names of invalid variables without their values", () => {
    const attempt = () =>
      parseServerEnv({ DATABASE_URL: "not-a-url", NEXTAUTH_SECRET: "short", CRON_SECRET: "tiny" });
    expect(attempt).toThrow(/CRON_SECRET, DATABASE_URL, NEXTAUTH_SECRET/);
    expect(attempt).not.toThrow(/not-a-url|short|tiny/);
  });
});
