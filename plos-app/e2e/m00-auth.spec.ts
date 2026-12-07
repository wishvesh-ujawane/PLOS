/**
 * M0 — Authentication.
 *
 * Exercises the real /login form (sign in + sign up) and the cookie-based
 * session. Does NOT use the authedPage fixture — we are testing auth itself.
 */
import { test, expect } from "@playwright/test";
import { prismaTest } from "./helpers/db";

test.describe("M0 — Auth", () => {
  test("login page renders and shows sign-in form", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByText("Welcome to PLOS")).toBeVisible();
    await expect(page.getByPlaceholder("you@example.com")).toBeVisible();
    await expect(page.getByPlaceholder("Password")).toBeVisible();
  });

  test("invalid credentials show error", async ({ page }) => {
    await page.goto("/login");
    await page.getByPlaceholder("you@example.com").fill("nobody@example.com");
    await page.getByPlaceholder("Password").fill("wrong-password");
    await page.getByRole("button", { name: "Sign in" }).last().click();
    // Scope to the form's alert — Next.js renders a hidden #__next-route-announcer__
    // role="alert" element and the toast also exposes role="alert", so a bare
    // getByRole("alert") triggers strict-mode violations.
    // 15s window: first cookie-auth POST after a cold dev server includes
    // route compilation + bcrypt compare and can take 6-12s on Windows.
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: /invalid/i })
        .first(),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("valid E2E user can sign in and reach dashboard", async ({ page }) => {
    await page.goto("/login");
    await page
      .getByPlaceholder("you@example.com")
      .fill(process.env.E2E_TEST_EMAIL ?? "plos-e2e@test.local");
    await page
      .getByPlaceholder("Password")
      .fill(process.env.E2E_TEST_PASSWORD ?? "e2e-test-password-123");
    await page.getByRole("button", { name: "Sign in" }).last().click();
    // 30s window: cold POST /api/auth/sign-in (route compile + bcrypt) plus
    // first-render compile of /dashboard can run 15-25s on Windows after a
    // fresh dev server boot. The default 10s budget caused intermittent
    // failures when this test ran first or after teardown.
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
  });

  test("sign-up creates new user and lands on dashboard", async ({ page }) => {
    const email = `e2e-newuser-${Date.now()}@test.local`;

    await page.goto("/login");
    await page.getByRole("button", { name: "Sign up" }).first().click();

    await page.getByPlaceholder(/first/i).fill("New");
    await page.getByPlaceholder(/last/i).fill("Tester");
    await page.getByPlaceholder("you@example.com").fill(email);
    await page
      .getByPlaceholder(/password/i)
      .first()
      .fill("strongpassword123");
    await page.getByRole("button", { name: "Create account" }).click();

    // 30s for the same cold-compile reasons as the sign-in flow above.
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });

    // Cleanup
    await prismaTest()
      .user.delete({ where: { email } })
      .catch(() => {});
  });

  test("unauthenticated visit to /dashboard redirects to /login", async ({ page, context }) => {
    await context.clearCookies();
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/, { timeout: 5_000 });
  });
});
