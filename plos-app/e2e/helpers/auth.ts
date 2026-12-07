/**
 * Auth helpers for specs that test sign-in itself. Other specs are already
 * signed in through the shared `storageState` created by the global setup.
 */
import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

export const E2E_EMAIL = process.env.E2E_TEST_EMAIL ?? "plos-e2e@test.local";
export const E2E_PASSWORD = process.env.E2E_TEST_PASSWORD ?? "e2e-test-password-123";

/** Signs in through the real form and waits for the redirect. */
export async function loginViaForm(
  page: Page,
  expectedPath: RegExp = /\/dashboard/,
): Promise<void> {
  await page.getByLabel("Email").fill(E2E_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(expectedPath, { timeout: 30_000 });
}
