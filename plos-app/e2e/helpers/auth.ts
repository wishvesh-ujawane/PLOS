/**
 * Auth helpers — sign in via API to get a session cookie, then
 * inject it into the browser context. Avoids re-filling the
 * login form in every spec.
 */
import type { Page, BrowserContext, APIRequestContext } from "@playwright/test";
import { expect } from "@playwright/test";

const E2E_EMAIL = process.env.E2E_TEST_EMAIL ?? "plos-e2e@test.local";
const E2E_PASSWORD = process.env.E2E_TEST_PASSWORD ?? "e2e-test-password-123";

/**
 * Hit /api/auth/sign-in with the canonical creds and copy the resulting
 * session cookie into the browser context.
 */
export async function loginAsE2EUser(
  context: BrowserContext,
  request: APIRequestContext,
): Promise<void> {
  const res = await request.post("/api/auth/sign-in", {
    data: { email: E2E_EMAIL, password: E2E_PASSWORD },
    failOnStatusCode: false,
  });

  if (!res.ok()) {
    const body = await res.text().catch(() => "");
    throw new Error(`[loginAsE2EUser] sign-in failed: ${res.status()} ${body}`);
  }

  const cookies = await request.storageState();
  await context.addCookies(cookies.cookies);
}

/**
 * UI-driven sign-in (used by the M0 spec to actually exercise the form).
 */
export async function loginViaForm(page: Page): Promise<void> {
  await page.goto("/login");
  await page.getByPlaceholder("you@example.com").fill(E2E_EMAIL);
  await page.getByPlaceholder("Password").fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).last().click();
  await expect(page).toHaveURL(/\/dashboard/);
}

/**
 * Convenience: sign out via the API + clear the context cookies.
 */
export async function logout(
  context: BrowserContext,
  request: APIRequestContext,
): Promise<void> {
  await request.post("/api/auth/sign-out", { failOnStatusCode: false });
  await context.clearCookies();
}
