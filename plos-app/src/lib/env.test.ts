import { describe, expect, it } from "vitest";
import { parseServerEnv } from "./env";

const valid = { DATABASE_URL: "postgresql://u:p@localhost:5432/db" };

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
      parseServerEnv({ DATABASE_URL: "not-a-url", APP_SECRET: "short", CRON_SECRET: "tiny" });
    expect(attempt).toThrow(/APP_SECRET, CRON_SECRET, DATABASE_URL/);
    expect(attempt).not.toThrow(/not-a-url|short|tiny/);
  });

  describe("on the production deployment (VERCEL_ENV=production)", () => {
    const prod = {
      ...valid,
      VERCEL_ENV: "production",
      APP_URL: "https://life.example.test",
      APP_SECRET: "x".repeat(32),
      CRON_SECRET: "y".repeat(16),
      AI_PROVIDER: "portkey",
    };

    it("starts when the core settings are present", () => {
      expect(parseServerEnv(prod).VERCEL_ENV).toBe("production");
    });

    it("refuses to start half-configured, naming only the variables", () => {
      const missing = () =>
        parseServerEnv({ ...prod, APP_URL: "", APP_SECRET: undefined, CRON_SECRET: undefined });
      expect(missing).toThrow(/APP_SECRET, APP_URL, CRON_SECRET/);
      expect(() => parseServerEnv({ ...prod, APP_URL: "http://life.example.test" })).toThrow(
        /APP_URL/,
      );
      expect(() => parseServerEnv({ ...prod, AI_PROVIDER: "fake" })).toThrow(/AI_PROVIDER/);
      expect(() => parseServerEnv({ ...prod, ENABLE_DESIGN_PAGE: "1" })).toThrow(
        /ENABLE_DESIGN_PAGE/,
      );
    });

    it("leaves stage and local runs as they were", () => {
      expect(() => parseServerEnv({ ...valid, VERCEL_ENV: "preview" })).not.toThrow();
      expect(() => parseServerEnv({ ...valid, NODE_ENV: "production" })).not.toThrow();
    });
  });
});
