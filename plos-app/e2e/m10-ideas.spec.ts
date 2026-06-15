/**
 * M10 — Ideas.
 */
import { test, expect } from "../e2e/fixtures";
import { prismaTest } from "../e2e/helpers/db";

test.describe("M10 — Ideas", () => {
  test("ideas page renders heading", async ({ authedPage }) => {
    await authedPage.goto("/ideas");
    await expect(authedPage.getByRole("heading", { name: "Ideas" })).toBeVisible();
  });

  test("can capture an idea via API", async ({ authedRequest, e2eUserId }) => {
    const res = await authedRequest.post("/api/ideas", {
      data: { content: "E2E — AI productivity coach" },
    });
    expect(res.ok()).toBe(true);

    const row = await prismaTest().idea.findFirst({
      where: { userId: e2eUserId, content: "E2E — AI productivity coach" },
    });
    expect(row).not.toBeNull();
  });
});
