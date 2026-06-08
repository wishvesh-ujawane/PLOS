/**
 * M6 — Goals.
 */
import { test, expect } from "../e2e/fixtures";
import { prismaTest } from "../e2e/helpers/db";

test.describe("M6 — Goals", () => {
  test("goals page renders heading", async ({ authedPage }) => {
    await authedPage.goto("/goals");
    await expect(authedPage.getByRole("heading", { name: "Goals" })).toBeVisible();
  });

  test("can create goal via API", async ({ authedPage, request, e2eUserId }) => {
    const res = await request.post("/api/goals", {
      data: {
        title: "E2E Goal — Ship PLOS",
        category: "CAREER",
        horizon: "LONG",
      },
    });
    expect(res.ok()).toBe(true);

    await authedPage.goto("/goals");
    await expect(authedPage.getByText("E2E Goal — Ship PLOS")).toBeVisible({ timeout: 5_000 });

    const row = await prismaTest().goal.findFirst({
      where: { userId: e2eUserId, title: "E2E Goal — Ship PLOS" },
    });
    expect(row).not.toBeNull();
    expect(row?.category).toBe("CAREER");
    expect(row?.horizon).toBe("LONG");
  });
});
