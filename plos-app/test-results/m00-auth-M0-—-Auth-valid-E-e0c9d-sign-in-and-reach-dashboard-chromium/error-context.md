# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: m00-auth.spec.ts >> M0 — Auth >> valid E2E user can sign in and reach dashboard
- Location: e2e\m00-auth.spec.ts:33:7

# Error details

```
Error: expect(page).toHaveURL(expected) failed

Expected pattern: /\/dashboard/
Received string:  "http://localhost:3000/login"
Timeout: 10000ms

Call log:
  - Expect "toHaveURL" with timeout 10000ms
    6 × unexpected value "http://localhost:3000/login"
    - waiting for" http://localhost:3000/dashboard" navigation to finish...

```

```yaml
- main:
  - heading "Welcome to PLOS" [level=3]
  - paragraph: Sign in with your email and password.
  - button "Sign in"
  - button "Sign up"
  - textbox "you@example.com": plos-e2e@test.local
  - textbox "Password": e2e-test-password-123
  - button "Signing in…" [disabled]
  - link "Forgot password?":
    - /url: /forgot
- region "Notifications alt+T"
- alert
```

# Test source

```ts
  1  | /**
  2  |  * M0 — Authentication.
  3  |  *
  4  |  * Exercises the real /login form (sign in + sign up) and the cookie-based
  5  |  * session. Does NOT use the authedPage fixture — we are testing auth itself.
  6  |  */
  7  | import { test, expect } from "@playwright/test";
  8  | import { prismaTest } from "./helpers/db";
  9  | 
  10 | test.describe("M0 — Auth", () => {
  11 |   test("login page renders and shows sign-in form", async ({ page }) => {
  12 |     await page.goto("/login");
  13 |     await expect(page.getByText("Welcome to PLOS")).toBeVisible();
  14 |     await expect(page.getByPlaceholder("you@example.com")).toBeVisible();
  15 |     await expect(page.getByPlaceholder("Password")).toBeVisible();
  16 |   });
  17 | 
  18 |   test("invalid credentials show error", async ({ page }) => {
  19 |     await page.goto("/login");
  20 |     await page.getByPlaceholder("you@example.com").fill("nobody@example.com");
  21 |     await page.getByPlaceholder("Password").fill("wrong-password");
  22 |     await page.getByRole("button", { name: "Sign in" }).last().click();
  23 |     // Scope to the form's alert — Next.js renders a hidden #__next-route-announcer__
  24 |     // role="alert" element and the toast also exposes role="alert", so a bare
  25 |     // getByRole("alert") triggers strict-mode violations.
  26 |     // 15s window: first cookie-auth POST after a cold dev server includes
  27 |     // route compilation + bcrypt compare and can take 6-12s on Windows.
  28 |     await expect(
  29 |       page.getByRole("alert").filter({ hasText: /invalid/i }).first(),
  30 |     ).toBeVisible({ timeout: 15_000 });
  31 |   });
  32 | 
  33 |   test("valid E2E user can sign in and reach dashboard", async ({ page }) => {
  34 |     await page.goto("/login");
  35 |     await page
  36 |       .getByPlaceholder("you@example.com")
  37 |       .fill(process.env.E2E_TEST_EMAIL ?? "plos-e2e@test.local");
  38 |     await page
  39 |       .getByPlaceholder("Password")
  40 |       .fill(process.env.E2E_TEST_PASSWORD ?? "e2e-test-password-123");
  41 |     await page.getByRole("button", { name: "Sign in" }).last().click();
> 42 |     await expect(page).toHaveURL(/\/dashboard/, { timeout: 10_000 });
     |                        ^ Error: expect(page).toHaveURL(expected) failed
  43 |   });
  44 | 
  45 |   test("sign-up creates new user and lands on dashboard", async ({ page }) => {
  46 |     const email = `e2e-newuser-${Date.now()}@test.local`;
  47 | 
  48 |     await page.goto("/login");
  49 |     await page.getByRole("button", { name: "Sign up" }).first().click();
  50 | 
  51 |     await page.getByPlaceholder(/first/i).fill("New");
  52 |     await page.getByPlaceholder(/last/i).fill("Tester");
  53 |     await page.getByPlaceholder("you@example.com").fill(email);
  54 |     await page.getByPlaceholder(/password/i).first().fill("strongpassword123");
  55 |     await page.getByRole("button", { name: "Create account" }).click();
  56 | 
  57 |     await expect(page).toHaveURL(/\/dashboard/, { timeout: 10_000 });
  58 | 
  59 |     // Cleanup
  60 |     await prismaTest().user.delete({ where: { email } }).catch(() => {});
  61 |   });
  62 | 
  63 |   test("unauthenticated visit to /dashboard redirects to /login", async ({ page, context }) => {
  64 |     await context.clearCookies();
  65 |     await page.goto("/dashboard");
  66 |     await expect(page).toHaveURL(/\/login/, { timeout: 5_000 });
  67 |   });
  68 | });
  69 | 
```