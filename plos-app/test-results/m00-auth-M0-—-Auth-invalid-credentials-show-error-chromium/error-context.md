# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: m00-auth.spec.ts >> M0 — Auth >> invalid credentials show error
- Location: e2e\m00-auth.spec.ts:18:7

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('alert')
Expected pattern: /invalid/i
Error: strict mode violation: getByRole('alert') resolved to 2 elements:
    1) <div role="alert" class="mb-3 flex items-start justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-destructive">…</div> aka getByText('Invalid email or password✕')
    2) <div role="alert" aria-live="assertive" id="__next-route-announcer__"></div> aka locator('[id="__next-route-announcer__"]')

Call log:
  - Expect "toContainText" with timeout 5000ms
  - waiting for getByRole('alert')
    7 × locator resolved to <div role="alert" aria-live="assertive" id="__next-route-announcer__"></div>
      - unexpected value ""

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - main [ref=e2]:
    - generic [ref=e3]:
      - generic [ref=e4]:
        - heading "Welcome to PLOS" [level=3] [ref=e5]
        - paragraph [ref=e6]: Sign in with your email and password.
      - generic [ref=e7]:
        - generic [ref=e8]:
          - button "Sign in" [ref=e9] [cursor=pointer]
          - button "Sign up" [ref=e10] [cursor=pointer]
        - alert [ref=e11]:
          - generic [ref=e12]: Invalid email or password
          - button "Dismiss" [ref=e13] [cursor=pointer]: ✕
        - generic [ref=e14]:
          - textbox "you@example.com" [ref=e15]: nobody@example.com
          - textbox "Password" [ref=e16]: wrong-password
          - button "Sign in" [ref=e17] [cursor=pointer]
          - link "Forgot password?" [ref=e19] [cursor=pointer]:
            - /url: /forgot
  - region "Notifications alt+T":
    - list:
      - listitem [ref=e20]:
        - img [ref=e22]
        - generic [ref=e25]: Invalid email or password
  - alert [ref=e26]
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
> 23 |     await expect(page.getByRole("alert")).toContainText(/invalid/i, { timeout: 5_000 });
     |                                           ^ Error: expect(locator).toContainText(expected) failed
  24 |   });
  25 | 
  26 |   test("valid E2E user can sign in and reach dashboard", async ({ page }) => {
  27 |     await page.goto("/login");
  28 |     await page
  29 |       .getByPlaceholder("you@example.com")
  30 |       .fill(process.env.E2E_TEST_EMAIL ?? "plos-e2e@test.local");
  31 |     await page
  32 |       .getByPlaceholder("Password")
  33 |       .fill(process.env.E2E_TEST_PASSWORD ?? "e2e-test-password-123");
  34 |     await page.getByRole("button", { name: "Sign in" }).last().click();
  35 |     await expect(page).toHaveURL(/\/dashboard/, { timeout: 10_000 });
  36 |   });
  37 | 
  38 |   test("sign-up creates new user and lands on dashboard", async ({ page }) => {
  39 |     const email = `e2e-newuser-${Date.now()}@test.local`;
  40 | 
  41 |     await page.goto("/login");
  42 |     await page.getByRole("button", { name: "Sign up" }).first().click();
  43 | 
  44 |     await page.getByPlaceholder(/first/i).fill("New");
  45 |     await page.getByPlaceholder(/last/i).fill("Tester");
  46 |     await page.getByPlaceholder("you@example.com").fill(email);
  47 |     await page.getByPlaceholder(/password/i).first().fill("strongpassword123");
  48 |     await page.getByRole("button", { name: "Create account" }).click();
  49 | 
  50 |     await expect(page).toHaveURL(/\/dashboard/, { timeout: 10_000 });
  51 | 
  52 |     // Cleanup
  53 |     await prismaTest().user.delete({ where: { email } }).catch(() => {});
  54 |   });
  55 | 
  56 |   test("unauthenticated visit to /dashboard redirects to /login", async ({ page, context }) => {
  57 |     await context.clearCookies();
  58 |     await page.goto("/dashboard");
  59 |     await expect(page).toHaveURL(/\/login/, { timeout: 5_000 });
  60 |   });
  61 | });
  62 | 
```