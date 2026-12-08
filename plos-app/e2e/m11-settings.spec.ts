/**
 * M11 — Settings (weekday work modes + profile).
 */
import { test, expect } from "../e2e/fixtures";
import { prismaTest } from "../e2e/helpers/db";

const DEFAULT_MODES = {
  "1": "WFO",
  "2": "WFO",
  "3": "WFO",
  "4": "WFO",
  "5": "WFO",
  "6": "SATURDAY",
  "7": "SUNDAY",
};

test.describe("M11 — Settings", () => {
  test("settings page renders heading", async ({ authedPage }) => {
    await authedPage.goto("/settings");
    await expect(authedPage.getByRole("heading", { name: "Settings" })).toBeVisible();
  });

  test("can change the weekday work modes and the value persists", async ({
    authedRequest,
    e2eUserId,
  }) => {
    const modes = { ...DEFAULT_MODES, "2": "WFH" };
    const res = await authedRequest.patch("/api/me", { data: { workModeByWeekday: modes } });
    expect(res.ok()).toBe(true);

    const user = await prismaTest().user.findUnique({ where: { id: e2eUserId } });
    expect(user?.workModeByWeekday).toEqual(modes);

    await authedRequest.patch("/api/me", { data: { workModeByWeekday: DEFAULT_MODES } });
  });
});
