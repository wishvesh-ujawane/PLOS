# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: m09-learning.spec.ts >> M9 — Learning >> can create a learning item via API
- Location: e2e\m09-learning.spec.ts:13:7

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Test source

```ts
  1  | /**
  2  |  * M9 — Learning.
  3  |  */
  4  | import { test, expect } from "../e2e/fixtures";
  5  | import { prismaTest } from "../e2e/helpers/db";
  6  | 
  7  | test.describe("M9 — Learning", () => {
  8  |   test("learning page renders heading", async ({ authedPage }) => {
  9  |     await authedPage.goto("/learning");
  10 |     await expect(authedPage.getByRole("heading", { name: "Learning" })).toBeVisible();
  11 |   });
  12 | 
  13 |   test("can create a learning item via API", async ({ request, e2eUserId }) => {
  14 |     const res = await request.post("/api/learning", {
  15 |       data: { title: "E2E — Master Postgres", type: "SKILL", status: "ACTIVE" },
  16 |     });
> 17 |     expect(res.ok()).toBe(true);
     |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  18 | 
  19 |     const row = await prismaTest().learningItem.findFirst({
  20 |       where: { userId: e2eUserId, title: "E2E — Master Postgres" },
  21 |     });
  22 |     expect(row).not.toBeNull();
  23 |     expect(row?.type).toBe("SKILL");
  24 |   });
  25 | });
  26 | 
```