# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: m11-settings.spec.ts >> M11 — Settings >> can change work mode via API and value persists
- Location: e2e\m11-settings.spec.ts:13:7

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Test source

```ts
  1  | /**
  2  |  * M11 — Settings (work mode + profile).
  3  |  */
  4  | import { test, expect } from "../e2e/fixtures";
  5  | import { prismaTest } from "../e2e/helpers/db";
  6  | 
  7  | test.describe("M11 — Settings", () => {
  8  |   test("settings page renders heading", async ({ authedPage }) => {
  9  |     await authedPage.goto("/settings");
  10 |     await expect(authedPage.getByRole("heading", { name: "Settings" })).toBeVisible();
  11 |   });
  12 | 
  13 |   test("can change work mode via API and value persists", async ({ request, e2eUserId }) => {
  14 |     const res = await request.patch("/api/user/work-mode", { data: { workMode: "WFO" } });
> 15 |     expect(res.ok()).toBe(true);
     |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  16 | 
  17 |     const user = await prismaTest().user.findUnique({ where: { id: e2eUserId } });
  18 |     expect(user?.workMode).toBe("WFO");
  19 | 
  20 |     // Reset
  21 |     await request.patch("/api/user/work-mode", { data: { workMode: "WFH" } });
  22 |   });
  23 | });
  24 | 
```