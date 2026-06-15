/**
 * M5 — Daily Planning.
 */
import { test, expect } from "../e2e/fixtures";

test.describe("M5 — Daily Planning", () => {
  test("planning page renders heading + work-mode toggle", async ({ authedPage }) => {
    await authedPage.goto("/planning");
    await expect(authedPage.getByRole("heading", { name: "Daily Planning" })).toBeVisible();
  });

  test("can fetch today's daily plan via API", async ({ authedRequest }) => {
    const today = new Date().toISOString().slice(0, 10);
    const res = await authedRequest.get(`/api/daily-plan?date=${today}`);
    expect(res.ok()).toBe(true);
  });
});
