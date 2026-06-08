/**
 * M4 — Habits.
 */
import { test, expect } from "../e2e/fixtures";
import { prismaTest } from "../e2e/helpers/db";

test.describe("M4 — Habits", () => {
  test("habits page renders heading", async ({ authedPage }) => {
    await authedPage.goto("/habits");
    await expect(authedPage.getByRole("heading", { name: "Habits" })).toBeVisible();
  });

  test("can create habit via API and see it listed", async ({ authedPage, request, e2eUserId }) => {
    const res = await request.post("/api/habits", {
      data: { title: "E2E Morning Walk" },
    });
    expect(res.ok()).toBe(true);

    await authedPage.goto("/habits");
    await expect(authedPage.getByText("E2E Morning Walk")).toBeVisible({ timeout: 5_000 });

    const row = await prismaTest().habit.findFirst({
      where: { userId: e2eUserId, title: "E2E Morning Walk" },
    });
    expect(row).not.toBeNull();
  });
});
