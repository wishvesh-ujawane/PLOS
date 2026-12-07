/**
 * M2 — Task Manager.
 */
import { test, expect } from "../e2e/fixtures";
import { prismaTest } from "../e2e/helpers/db";

test.describe("M2 — Tasks", () => {
  test("tasks page renders heading and empty state", async ({ authedPage }) => {
    // Cold /tasks route compile + Playwright context teardown after the
    // shared session setup can exceed the default 30s budget on the home
    // PC under load. Give it room.
    test.setTimeout(60_000);
    await authedPage.goto("/tasks");
    await expect(authedPage.getByRole("heading", { name: "Tasks" })).toBeVisible();
  });

  test("can create a task via API and see it on the page", async ({
    authedPage,
    authedRequest,
    e2eUserId,
  }) => {
    // The Tasks page defaults to the TODAY view, which only matches tasks that
    // either have todayFlag=true OR a dueDate of today. We set todayFlag so the
    // newly created task is visible without flipping tabs.
    const res = await authedRequest.post("/api/tasks", {
      data: { title: "E2E created task", priority: "P2", todayFlag: true },
    });
    expect(res.ok()).toBe(true);

    await authedPage.goto("/tasks");
    await expect(authedPage.getByText("E2E created task")).toBeVisible({ timeout: 5_000 });

    // Verify DB row exists
    const row = await prismaTest().task.findFirst({
      where: { userId: e2eUserId, title: "E2E created task" },
    });
    expect(row).not.toBeNull();
  });

  test("can complete a task", async ({ authedRequest, e2eUserId }) => {
    // Seed via API
    const created = await authedRequest.post("/api/tasks", {
      data: { title: "Task to complete", priority: "P3" },
    });
    const { id } = await created.json();

    const done = await authedRequest.patch(`/api/tasks/${id}`, {
      data: { completed: true },
    });
    expect(done.ok()).toBe(true);

    const row = await prismaTest().task.findUnique({ where: { id } });
    expect(row?.completed).toBe(true);
    expect(row?.completedAt).not.toBeNull();
    expect(row?.userId).toBe(e2eUserId);
  });
});
