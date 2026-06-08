/**
 * Custom Playwright fixtures.
 *
 * `authedPage` — a Page already signed in as the E2E user, with the
 *                test user's data wiped so each spec starts clean.
 */
import { test as base, expect } from "@playwright/test";
import { loginAsE2EUser } from "./helpers/auth";
import { getE2EUserId, wipeUserData } from "./helpers/db";

type Fixtures = {
  authedPage: import("@playwright/test").Page;
  e2eUserId: string;
};

export const test = base.extend<Fixtures>({
  e2eUserId: async ({}, use) => {
    const id = await getE2EUserId();
    await use(id);
  },
  authedPage: async ({ page, context, request, e2eUserId }, use) => {
    await wipeUserData(e2eUserId);
    await loginAsE2EUser(context, request);
    await use(page);
  },
});

export { expect };
