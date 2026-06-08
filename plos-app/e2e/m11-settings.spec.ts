/**
 * M11 — Settings (work mode + profile).
 */
import { test, expect } from "../e2e/fixtures";
import { prismaTest } from "../e2e/helpers/db";

test.describe("M11 — Settings", () => {
  test("settings page renders heading", async ({ authedPage }) => {
    await authedPage.goto("/settings");
    await expect(authedPage.getByRole("heading", { name: "Settings" })).toBeVisible();
  });

  test("can change work mode via API and value persists", async ({ request, e2eUserId }) => {
    const res = await request.patch("/api/user/work-mode", { data: { workMode: "WFO" } });
    expect(res.ok()).toBe(true);

    const user = await prismaTest().user.findUnique({ where: { id: e2eUserId } });
    expect(user?.workMode).toBe("WFO");

    // Reset
    await request.patch("/api/user/work-mode", { data: { workMode: "WFH" } });
  });
});
