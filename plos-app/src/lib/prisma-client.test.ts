import { describe, expect, it } from "vitest";
import { poolConfig } from "./prisma-client";

describe("poolConfig", () => {
  it("drops Prisma-only parameters and uses connection_limit as the pool size", () => {
    const config = poolConfig(
      "postgresql://u:p%40ss@host:6543/postgres?pgbouncer=true&connection_limit=1&application_name=plos",
    );
    expect(config.max).toBe(1);
    expect(config.connectionString).toBe(
      "postgresql://u:p%40ss@host:6543/postgres?application_name=plos",
    );
    expect(config).not.toHaveProperty("ssl");
  });

  it("defaults to a small pool and a 5 s connect timeout", () => {
    const config = poolConfig("postgresql://u:p@host:5432/db");
    expect(config.max).toBe(3);
    expect(config.connectionTimeoutMillis).toBe(5_000);
  });

  it("keeps Prisma 6 meaning for sslmode=require and verifies for verify-full", () => {
    expect(poolConfig("postgresql://h/db?sslmode=require").ssl).toEqual({
      rejectUnauthorized: false,
    });
    expect(poolConfig("postgresql://h/db?sslmode=verify-full").ssl).toEqual({
      rejectUnauthorized: true,
    });
    expect(poolConfig("postgresql://h/db?sslmode=disable").ssl).toBe(false);
  });

  it("honours channel_binding (pg ignores it in the URL), only over TLS", () => {
    const neon = poolConfig("postgresql://h/db?sslmode=require&channel_binding=require");
    expect(neon.enableChannelBinding).toBe(true);
    expect(neon.connectionString).toBe("postgresql://h/db");
    expect(poolConfig("postgresql://h/db?sslmode=require").enableChannelBinding).toBeUndefined();
    expect(
      poolConfig("postgresql://h/db?sslmode=disable&channel_binding=require").enableChannelBinding,
    ).toBeUndefined();
  });
});
