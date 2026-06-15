# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: m07-journal.spec.ts >> M7 — Journal >> can save a journal entry via API
- Location: e2e\m07-journal.spec.ts:13:7

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Test source

```ts
  1  | /**
  2  |  * M7 — Journal.
  3  |  */
  4  | import { test, expect } from "../e2e/fixtures";
  5  | import { prismaTest } from "../e2e/helpers/db";
  6  | 
  7  | test.describe("M7 — Journal", () => {
  8  |   test("journal page renders for today", async ({ authedPage }) => {
  9  |     await authedPage.goto("/journal");
  10 |     await expect(authedPage.getByRole("heading", { level: 1 })).toBeVisible();
  11 |   });
  12 | 
  13 |   test("can save a journal entry via API", async ({ request, e2eUserId }) => {
  14 |     const today = new Date().toISOString().slice(0, 10);
  15 |     const res = await request.put("/api/journal", {
  16 |       data: { date: today, contentText: "E2E journal entry for today." },
  17 |     });
> 18 |     expect(res.ok()).toBe(true);
     |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  19 | 
  20 |     const row = await prismaTest().journal.findFirst({
  21 |       where: { userId: e2eUserId },
  22 |       orderBy: { date: "desc" },
  23 |     });
  24 |     expect(row).not.toBeNull();
  25 |     expect(row?.contentText).toContain("E2E journal entry");
  26 |   });
  27 | });
  28 | 
```