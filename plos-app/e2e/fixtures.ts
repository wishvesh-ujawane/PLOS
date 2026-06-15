/**
 * Custom Playwright fixtures.
 *
 * `authedPage`    — a Page already signed in as the E2E user.
 * `authedRequest` — an APIRequestContext already carrying the E2E user's
 *                   session cookie. Use this whenever a spec calls the API
 *                   directly without driving the UI.
 *
 * Both fixtures share a single `e2eSession` setup that wipes the test
 * user's data and signs in once per test, so combining them in the same
 * test does not double-login or double-wipe.
 */
import { test as base, expect } from "@playwright/test";
import type { APIRequestContext, Page } from "@playwright/test";
import { loginAsE2EUser } from "./helpers/auth";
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
  // Shared setup: wipe + login. Runs once per test (Playwright memoises
  // fixtures), so authedPage + authedRequest in the same test share it.
  e2eSession: async ({ context, request, e2eUserId }, use) => {
    await wipeUserData(e2eUserId);
    await loginAsE2EUser(context, request);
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
