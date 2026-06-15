# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: m08-health.spec.ts >> M8 — Health >> can log a health entry via API
- Location: e2e\m08-health.spec.ts:13:7

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Test source

```ts
  1  | /**
  2  |  * M8 — Health.
  3  |  */
  4  | import { test, expect } from "../e2e/fixtures";
  5  | import { prismaTest } from "../e2e/helpers/db";
  6  | 
  7  | test.describe("M8 — Health", () => {
  8  |   test("health page renders heading", async ({ authedPage }) => {
  9  |     await authedPage.goto("/health");
  10 |     await expect(authedPage.getByRole("heading", { name: "Health" })).toBeVisible();
  11 |   });
  12 | 
  13 |   test("can log a health entry via API", async ({ request, e2eUserId }) => {
  14 |     const today = new Date().toISOString().slice(0, 10);
  15 |     const res = await request.post("/api/health", {
  16 |       data: { type: "STEPS", value: 8500, date: today },
  17 |     });
> 18 |     expect(res.ok()).toBe(true);
     |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  19 | 
  20 |     const row = await prismaTest().healthLog.findFirst({
  21 |       where: { userId: e2eUserId, type: "STEPS" },
  22 |       orderBy: { date: "desc" },
  23 |     });
  24 |     expect(row).not.toBeNull();
  25 |     expect(row?.value).toBe(8500);
  26 |   });
  27 | });
  28 | 
```