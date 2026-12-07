import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const alias = {
  "@": fileURLToPath(new URL("./src", import.meta.url)),
  // `server-only` throws outside a React Server Components build.
  "server-only": fileURLToPath(new URL("./tests/support/empty-module.ts", import.meta.url)),
};

// `src/lib/env.ts` validates on import. Fake values only; unit tests never connect.
const placeholderEnv = {
  DATABASE_URL: "postgresql://unit:unit@localhost:5432/unit",
  CRON_SECRET: "unit-test-cron-secret",
};

/**
 * Two projects (ARCHITECTURE §15, AGENTS.md §14):
 * - unit: pure logic, no database — runs locally and in CI.
 * - integration: needs Postgres (`DATABASE_URL`) — runs in CI only (PD3).
 */
export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: {
          name: "unit",
          environment: "node",
          include: ["src/**/*.test.ts", "tests/unit/**/*.test.ts"],
          env: placeholderEnv,
        },
      },
      {
        resolve: { alias },
        test: {
          name: "integration",
          environment: "node",
          include: ["tests/integration/**/*.test.ts"],
          fileParallelism: false,
          testTimeout: 30_000,
          // Fake values for HMAC-ing token secrets and the cron bearer; CI never uses real ones.
          env: {
            APP_SECRET: process.env.APP_SECRET ?? "integration-placeholder-app-secret-32+",
            CRON_SECRET: process.env.CRON_SECRET ?? "integration-placeholder-cron-secret",
          },
        },
      },
    ],
  },
});
