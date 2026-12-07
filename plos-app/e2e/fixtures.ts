/**
 * Custom Playwright fixtures.
 *
 * `authedPage`    — a Page already signed in as the E2E user.
 * `authedRequest` — an APIRequestContext already carrying the E2E user's
 *                   session cookie. Use this whenever a spec calls the API
 *                   directly without driving the UI.
 *
 * Both fixtures share a single `e2eSession` setup that wipes the test
 * user's data once per test. Both are signed in through the shared
 * `storageState`, so no spec signs in per test.
 */
import { test as base, expect } from "@playwright/test";
import type { APIRequestContext, Page } from "@playwright/test";
import { getE2EUserId, wipeUserData } from "./helpers/db";

type Fixtures = {
  e2eUserId: string;
  e2eSession: void;
  authedPage: Page;
  authedRequest: APIRequestContext;
};

export const test = base.extend<Fixtures>({
  e2eUserId: async ({}, use) => {
    const id = await getE2EUserId();
    await use(id);
  },
  // Shared setup: wipe the E2E user's data. The session cookie comes from the
  // `storageState` written by the global setup (playwright.config.ts).
  e2eSession: async ({ e2eUserId }, use) => {
    await wipeUserData(e2eUserId);
    await use();
  },
  authedPage: async ({ page, e2eSession }, use) => {
    void e2eSession;
    await use(page);
  },
  authedRequest: async ({ request, e2eSession }, use) => {
    void e2eSession;
    await use(request);
  },
});

export { expect };
