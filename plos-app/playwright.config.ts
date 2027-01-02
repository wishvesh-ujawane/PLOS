import { defineConfig, devices } from "@playwright/test";
import { BASE_URL, STATE_FILE, STORAGE_URL } from "./e2e/helpers/paths";

/**
 * PLOS E2E configuration — owned by AGENT-TEST-E2E.
 *
 * Env vars are loaded by the npm script:
 *   "test:e2e": "dotenv -e .env.test -- playwright test"
 *
 * So inside the test process, DATABASE_URL points at `plos_test`
 * (localhost:5432) and the seed user is plos-e2e@test.local.
 */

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
    // API requests from `request` fixtures must look same-origin to pass the CSRF guard.
    extraHTTPHeaders: { Origin: new URL(BASE_URL).origin },
    // Signed in as the E2E user; auth specs opt out with an empty state.
    storageState: STATE_FILE,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    testIdAttribute: "data-testid",
  },

  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      // Runs at both tablet sizes and on the phone instead.
      testIgnore: /v2-two-pane\.spec\.ts/,
    },
    {
      // DESIGN.md §12: every journey also works on a phone. v1 specs are
      // desktop-only, so this project runs only specs tagged `@mobile`
      // (v2 specs add the tag as each module is rebuilt).
      name: "pixel-7",
      use: { ...devices["Pixel 7"] },
      grep: /@mobile/,
    },
    {
      // DESIGN.md §12: the 64 px icon rail between phone and desktop, on touch. Only the
      // shell, Board and two-pane specs run here, so the pipeline stays quick.
      name: "tablet",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 820, height: 1180 },
        hasTouch: true,
      },
      testMatch: /(p4-shell|q1-board-states|v2-two-pane)\.spec\.ts/,
      grepInvert: /@desktop/,
    },
    {
      // The same tablet turned: the full sidebar beside two panes (DESIGN.md §8.30).
      name: "tablet-landscape",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1180, height: 820 },
        hasTouch: true,
      },
      testMatch: /v2-two-pane\.spec\.ts/,
    },
  ],

  webServer: {
    // CI runs the production build (`next build` first); locally the dev server.
    command: process.env.CI ? "npm run start" : "npm run dev",
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    stdout: "ignore",
    stderr: "pipe",
    env: {
      // Force the server into the test DB even if started by Playwright.
      NODE_ENV: process.env.CI ? "production" : "test",
      // A fake Storage on this machine, so files can be added (no real key is involved).
      SUPABASE_URL: STORAGE_URL,
      SUPABASE_SERVICE_ROLE_KEY: "e2e-fake-storage-key",
      STORAGE_BUCKET: "e2e-files",
    },
  },
});
