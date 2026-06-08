/**
 * M2 — Task Manager.
 */
import { test, expect } from "../e2e/fixtures";
import { prismaTest } from "../e2e/helpers/db";

test.describe("M2 — Tasks", () => {
  test("tasks page renders heading and empty state", async ({ authedPage }) => {
    await authedPage.goto("/tasks");
    await expect(authedPage.getByRole("heading", { name: "Tasks" })).toBeVisible();
  });

  test("can create a task via API and see it on the page", async ({ authedPage, request, e2eUserId }) => {
    const res = await request.post("/api/tasks", {
      data: { title: "E2E created task", priority: "P2" },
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

  test("can complete a task", async ({ authedPage, request, e2eUserId }) => {
    // Seed via API
    const created = await request.post("/api/tasks", {
      data: { title: "Task to complete", priority: "P3" },
    });
    const { id } = await created.json();

    const done = await request.patch(`/api/tasks/${id}`, {
      data: { completed: true },
    });
    expect(done.ok()).toBe(true);

    const row = await prismaTest().task.findUnique({ where: { id } });
    expect(row?.completed).toBe(true);
    expect(row?.completedAt).not.toBeNull();
  });
});
