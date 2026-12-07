/**
 * M0 — Authentication (ARCHITECTURE §7.5, v2 spec). Covers the browser side of
 * checklist cases #2, #4, #7, #9, #19 and #20; the rest are integration tests
 * (tests/integration/auth.test.ts). These specs start signed out.
 */
import { test, expect } from "@playwright/test";
import { E2E_EMAIL, loginViaForm } from "./helpers/auth";
import { BASE_URL } from "./helpers/paths";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("M0 — Auth @mobile", () => {
  test("login form: labels, autocomplete, paste allowed, no sign-up once an owner exists", async ({
    page,
  }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Create account" })).toHaveCount(0);

    const email = page.getByLabel("Email");
    const password = page.getByLabel("Password", { exact: true });
    await expect(email).toHaveAttribute("autocomplete", "username");
    await expect(password).toHaveAttribute("autocomplete", "current-password");

    const pasteBlocked = await password.evaluate((el) => {
      const event = new ClipboardEvent("paste", { cancelable: true, bubbles: true });
      el.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(pasteBlocked).toBe(false);
  });

  test("wrong password shows the generic error", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(E2E_EMAIL);
    await page.getByLabel("Password", { exact: true }).fill("not-the-right-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Email or password is incorrect.")).toBeVisible({
      timeout: 15_000,
    });
  });

  test("sign-in sets a secure session cookie and returns to the original page", async ({
    page,
    context,
  }) => {
    await page.goto("/tasks");
    await expect(page).toHaveURL(/\/login\?reason=expired&callbackUrl=%2Ftasks/);
    await expect(page.getByText("Your session ended. Sign in again to continue.")).toBeVisible();

    await loginViaForm(page, /\/tasks$/);
    const cookie = (await context.cookies()).find((c) => c.name === "plos_session");
    expect(cookie).toBeDefined();
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.sameSite).toBe("Lax");
    expect(cookie?.path).toBe("/");
    const days = ((cookie?.expires ?? 0) * 1000 - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(29);
    expect(days).toBeLessThanOrEqual(30);
  });

  test("an off-site callbackUrl is ignored", async ({ page }) => {
    await page.goto("/login?callbackUrl=https%3A%2F%2Fevil.example%2Fsteal");
    await loginViaForm(page, /\/dashboard$/);
  });

  test("a made-up session cookie is sent back to sign-in", async ({ page, context }) => {
    await context.addCookies([{ name: "plos_session", value: "made-up-token", url: BASE_URL }]);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?reason=expired/);
  });

  test("sign-out ends the session everywhere it was used", async ({ page, context }) => {
    await page.goto("/login");
    await loginViaForm(page);
    const token = (await context.cookies()).find((c) => c.name === "plos_session")?.value;
    expect(token).toBeTruthy();

    const out = await page.request.post("/api/auth/sign-out");
    expect(out.status()).toBe(200);
    expect((await context.cookies()).find((c) => c.name === "plos_session")).toBeUndefined();

    const reused = await page.request.get("/api/me", {
      headers: { cookie: `plos_session=${token}` },
    });
    expect(reused.status()).toBe(401);
  });
});
