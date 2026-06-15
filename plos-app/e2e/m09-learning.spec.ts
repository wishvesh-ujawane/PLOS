/**
 * M9 — Learning.
 */
import { test, expect } from "../e2e/fixtures";
import { prismaTest } from "../e2e/helpers/db";

test.describe("M9 — Learning", () => {
  test("learning page renders heading", async ({ authedPage }) => {
    await authedPage.goto("/learning");
    await expect(authedPage.getByRole("heading", { name: "Learning" })).toBeVisible();
  });

  test("can create a learning item via API", async ({ authedRequest, e2eUserId }) => {
    const res = await authedRequest.post("/api/learning", {
      data: { title: "E2E — Master Postgres", type: "SKILL", status: "ACTIVE" },
    });
    expect(res.ok()).toBe(true);

    const row = await prismaTest().learningItem.findFirst({
      where: { userId: e2eUserId, title: "E2E — Master Postgres" },
    });
    expect(row).not.toBeNull();
    expect(row?.type).toBe("SKILL");
  });
});
