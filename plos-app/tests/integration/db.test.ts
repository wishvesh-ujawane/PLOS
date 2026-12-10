import { createPrismaClient } from "@/lib/prisma-client";
import { afterAll, describe, expect, it } from "vitest";

/**
 * CI-only smoke test (PD3): proves the integration project reaches the
 * GitHub Actions Postgres service with the current schema applied.
 */
const prisma = createPrismaClient(process.env.DATABASE_URL ?? "");

afterAll(async () => {
  await prisma.$disconnect();
});

describe("database connectivity", () => {
  it("connects to the test database", async () => {
    const rows = await prisma.$queryRaw<{ ok: number }[]>`SELECT 1 AS ok`;
    expect(rows[0]?.ok).toBe(1);
  });

  it("has the application schema", async () => {
    await expect(prisma.user.count()).resolves.toBeGreaterThanOrEqual(0);
  });
});
