# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: m02-tasks.spec.ts >> M2 — Tasks >> can create a task via API and see it on the page
- Location: e2e\m02-tasks.spec.ts:13:7

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('E2E created task')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" with timeout 5000ms
  - waiting for getByText('E2E created task')

```

```yaml
- complementary:
  - link "P PLOS Life OS":
    - /url: /dashboard
  - navigation:
    - paragraph: Overview
    - list:
      - listitem:
        - link "Dashboard":
          - /url: /dashboard
      - listitem:
        - link "Daily Planning":
          - /url: /planning
      - listitem:
        - link "PLOS Chat":
          - /url: /chat
      - listitem:
        - link "Backlog":
          - /url: /backlog
    - paragraph: Do
    - list:
      - listitem:
        - link "Projects":
          - /url: /projects
      - listitem:
        - link "Tasks":
          - /url: /tasks
      - listitem:
        - link "Ideas":
          - /url: /ideas
    - paragraph: Grow
    - list:
      - listitem:
        - link "Goals":
          - /url: /goals
      - listitem:
        - link "Habits":
          - /url: /habits
      - listitem:
        - link "Learning":
          - /url: /learning
    - paragraph: Life
    - list:
      - listitem:
        - link "Health":
          - /url: /health
      - listitem:
        - link "Finance":
          - /url: /finance
      - listitem:
        - link "Relations":
          - /url: /relations
    - paragraph: Reflect
    - list:
      - listitem:
        - link "Journal":
          - /url: /journal
      - listitem:
        - link "Reviews":
          - /url: /reviews/weekly
  - link "Settings":
    - /url: /settings
- banner:
  - text: Monday, 15 Jun 2026
  - button "WFH"
  - button "WFO"
  - button "SATURDAY"
  - button "SUNDAY"
  - button "Open command palette": Quick… ⌘K
- main:
  - heading "Tasks" [level=1]
  - button "New task"
  - button "Today"
  - button "Week"
  - button "Overdue"
  - button "Inbox"
  - button "All"
  - button "Done"
  - textbox "Search tasks…"
  - combobox:
    - option "All priorities" [selected]
    - option "P1 only"
    - option "P2 only"
    - option "P3 only"
    - option "P4 only"
  - text: Nothing here. Hit New task to capture your first action.
- region "Notifications alt+T"
- alert
```

# Test source

```ts
  1  | /**
  2  |  * M2 — Task Manager.
  3  |  */
  4  | import { test, expect } from "../e2e/fixtures";
  5  | import { prismaTest } from "../e2e/helpers/db";
  6  | 
  7  | test.describe("M2 — Tasks", () => {
  8  |   test("tasks page renders heading and empty state", async ({ authedPage }) => {
  9  |     await authedPage.goto("/tasks");
  10 |     await expect(authedPage.getByRole("heading", { name: "Tasks" })).toBeVisible();
  11 |   });
  12 | 
  13 |   test("can create a task via API and see it on the page", async ({ authedPage, request, e2eUserId }) => {
  14 |     const res = await request.post("/api/tasks", {
  15 |       data: { title: "E2E created task", priority: "P2" },
  16 |     });
  17 |     expect(res.ok()).toBe(true);
  18 | 
  19 |     await authedPage.goto("/tasks");
> 20 |     await expect(authedPage.getByText("E2E created task")).toBeVisible({ timeout: 5_000 });
     |                                                            ^ Error: expect(locator).toBeVisible() failed
  21 | 
  22 |     // Verify DB row exists
  23 |     const row = await prismaTest().task.findFirst({
  24 |       where: { userId: e2eUserId, title: "E2E created task" },
  25 |     });
  26 |     expect(row).not.toBeNull();
  27 |   });
  28 | 
  29 |   test("can complete a task", async ({ authedPage, request, e2eUserId }) => {
  30 |     // Seed via API
  31 |     const created = await request.post("/api/tasks", {
  32 |       data: { title: "Task to complete", priority: "P3" },
  33 |     });
  34 |     const { id } = await created.json();
  35 | 
  36 |     const done = await request.patch(`/api/tasks/${id}`, {
  37 |       data: { completed: true },
  38 |     });
  39 |     expect(done.ok()).toBe(true);
  40 | 
  41 |     const row = await prismaTest().task.findUnique({ where: { id } });
  42 |     expect(row?.completed).toBe(true);
  43 |     expect(row?.completedAt).not.toBeNull();
  44 |   });
  45 | });
  46 | 
```