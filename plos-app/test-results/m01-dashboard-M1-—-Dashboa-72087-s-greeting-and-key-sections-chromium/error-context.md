# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: m01-dashboard.spec.ts >> M1 — Dashboard >> dashboard renders greeting and key sections
- Location: e2e\m01-dashboard.spec.ts:8:7

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('heading', { level: 1 })
Expected pattern: /Good (morning|afternoon|evening)/i
Received string:  "Winding down, E2E."
Timeout: 5000ms

Call log:
  - Expect "toContainText" with timeout 5000ms
  - waiting for getByRole('heading', { level: 1 })
    13 × locator resolved to <h1 class="mt-1 text-2xl font-semibold sm:text-3xl">…</h1>
       - unexpected value "Winding down, E2E."

```

```yaml
- heading "Winding down, E2E." [level=1]
```

# Test source

```ts
  1  | /**
  2  |  * M1 — Dashboard (Morning Dashboard).
  3  |  * Just verifies the page loads and renders the greeting + key sections.
  4  |  */
  5  | import { test, expect } from "../e2e/fixtures";
  6  | 
  7  | test.describe("M1 — Dashboard", () => {
  8  |   test("dashboard renders greeting and key sections", async ({ authedPage }) => {
  9  |     await authedPage.goto("/dashboard");
  10 | 
  11 |     // Greeting (dynamic — Good morning / afternoon / evening)
> 12 |     await expect(authedPage.getByRole("heading", { level: 1 })).toContainText(
     |                                                                 ^ Error: expect(locator).toContainText(expected) failed
  13 |       /Good (morning|afternoon|evening)/i,
  14 |       { timeout: 5_000 },
  15 |     );
  16 |   });
  17 | 
  18 |   test("sidebar navigation shows core modules", async ({ authedPage }) => {
  19 |     await authedPage.goto("/dashboard");
  20 |     for (const label of ["Tasks", "Projects", "Habits", "Goals", "Planning", "Journal"]) {
  21 |       await expect(authedPage.getByRole("link", { name: label })).toBeVisible();
  22 |     }
  23 |   });
  24 | });
  25 | 
```