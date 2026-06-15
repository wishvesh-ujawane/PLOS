# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: m10-ideas.spec.ts >> M10 — Ideas >> can capture an idea via API
- Location: e2e\m10-ideas.spec.ts:13:7

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Test source

```ts
  1  | /**
  2  |  * M10 — Ideas.
  3  |  */
  4  | import { test, expect } from "../e2e/fixtures";
  5  | import { prismaTest } from "../e2e/helpers/db";
  6  | 
  7  | test.describe("M10 — Ideas", () => {
  8  |   test("ideas page renders heading", async ({ authedPage }) => {
  9  |     await authedPage.goto("/ideas");
  10 |     await expect(authedPage.getByRole("heading", { name: "Ideas" })).toBeVisible();
  11 |   });
  12 | 
  13 |   test("can capture an idea via API", async ({ request, e2eUserId }) => {
  14 |     const res = await request.post("/api/ideas", {
  15 |       data: { content: "E2E — AI productivity coach" },
  16 |     });
> 17 |     expect(res.ok()).toBe(true);
     |                      ^ Error: expect(received).toBe(expected) // Object.is equality
  18 | 
  19 |     const row = await prismaTest().idea.findFirst({
  20 |       where: { userId: e2eUserId, content: "E2E — AI productivity coach" },
  21 |     });
  22 |     expect(row).not.toBeNull();
  23 |   });
  24 | });
  25 | 
```