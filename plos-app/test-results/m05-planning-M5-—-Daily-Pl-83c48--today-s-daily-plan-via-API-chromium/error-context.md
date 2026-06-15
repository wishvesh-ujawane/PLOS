# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: m05-planning.spec.ts >> M5 — Daily Planning >> can fetch today's daily plan via API
- Location: e2e\m05-planning.spec.ts:12:7

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Test source

```ts
  1  | /**
  2  |  * M5 — Daily Planning.
  3  |  */
  4  | import { test, expect } from "../e2e/fixtures";
  5  | 
  6  | test.describe("M5 — Daily Planning", () => {
  7  |   test("planning page renders heading + work-mode toggle", async ({ authedPage }) => {
  8  |     await authedPage.goto("/planning");
  9  |     await expect(authedPage.getByRole("heading", { name: "Daily Planning" })).toBeVisible();
  10 |   });
  11 | 
  12 |   test("can fetch today's daily plan via API", async ({ request }) => {
  13 |     const today = new Date().toISOString().slice(0, 10);
  14 |     const res = await request.get(`/api/daily-plan?date=${today}`);
> 15 |     expect(res.ok()).toBe(true);
     |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  16 |   });
  17 | });
  18 | 
```