/**
 * M8 — Health.
 */
import { test, expect } from "../e2e/fixtures";
import { prismaTest } from "../e2e/helpers/db";

test.describe("M8 — Health", () => {
  test("health page renders heading", async ({ authedPage }) => {
    await authedPage.goto("/health");
    await expect(authedPage.getByRole("heading", { name: "Health" })).toBeVisible();
  });

  test("can log a health entry via API", async ({ authedRequest, e2eUserId }) => {
    const today = new Date().toISOString().slice(0, 10);
    const res = await authedRequest.post("/api/health", {
      data: { type: "STEPS", value: 8500, date: today },
    });
    expect(res.ok()).toBe(true);

    const row = await prismaTest().healthLog.findFirst({
      where: { userId: e2eUserId, type: "STEPS" },
      orderBy: { date: "desc" },
    });
    expect(row).not.toBeNull();
    expect(row?.value).toBe(8500);
  });
});
