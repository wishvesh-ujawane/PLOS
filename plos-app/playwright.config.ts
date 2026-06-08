import { defineConfig, devices } from "@playwright/test";

/**
 * PLOS E2E configuration — owned by AGENT-TEST-E2E.
 *
 * Env vars are loaded by the npm script:
 *   "test:e2e": "dotenv -e .env.test -- playwright test"
 *
 * So inside the test process, DATABASE_URL points at `plos_test`
 * (localhost:5432) and the seed user is plos-e2e@test.local.
 */
const PORT = Number(process.env.PORT ?? 3000);
const BASE_URL = process.env.NEXT_PUBLIC_APP_URL ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false, // we share one Postgres DB; keep deterministic
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",

  timeout: 30_000,
  expect: { timeout: 5_000 },

  globalSetup: "./e2e/global.setup.ts",

  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    testIdAttribute: "data-testid",
  },

  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],

  webServer: {
    // Use the already-built dev server. Tests assume the app is reachable.
    // Reuse a running server when available to avoid restart noise.
    command: "npm run dev",
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: "ignore",
    stderr: "pipe",
    env: {
      // Force the dev server into the test DB even if started by Playwright.
      NODE_ENV: "test",
    },
  },
});
