/**
 * Autopilot R2a (PRD FR-GOL-04, FR-HAB-02, FR-PLN-11) with the fake AI: plan a
 * goal and approve one of its items, ask for routine suggestions, and give a
 * habit days and a time.
 */
import { expect, test } from "./fixtures";

test.describe("Autopilot R2a", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("plans a goal and applies an approved criterion", async ({
    authedPage: page,
    authedRequest,
  }) => {
    expect((await authedRequest.post("/api/goals", { data: { title: "Pass CCAR-P" } })).ok()).toBe(
      true,
    );
    await page.goto("/goals");
    await page.getByRole("button", { name: "More for 'Pass CCAR-P'" }).click();
    await page.getByRole("menuitem", { name: "Plan this goal" }).click();
    await expect(page.getByText(/suggestions for 'Pass CCAR-P' are waiting for you/)).toBeVisible();

    await page.getByRole("link", { name: "Review in Approvals" }).click();
    await expect(page).toHaveURL(/\/approvals$/);
    const waiting = page.getByRole("list", { name: "Pending approvals" });
    await waiting.getByRole("button", { name: /^10 minutes of prep/ }).click();
    await expect(
      page
        .getByRole("article", { name: "10 minutes of prep" })
        .getByText(/Mon, Wed, Fri at 7:30 AM/),
    ).toBeVisible();
    await waiting.getByRole("button", { name: /^Finished the first full run-through/ }).click();
    const criterion = page.getByRole("article", { name: "Finished the first full run-through" });
    await expect(criterion.getByText("Goal: done when")).toBeVisible();
    await criterion.getByRole("button", { name: "Approve" }).click();
    await expect(criterion).toBeHidden();

    await page.goto("/goals");
    await expect(page.getByText("0 of 1 criteria met")).toBeVisible();
  });

  test("suggests routine changes to approve", async ({ authedPage: page }) => {
    await page.goto("/settings/routine");
    await page.getByRole("button", { name: "Suggest improvements" }).click();
    await expect(page.getByText("2 suggestions are waiting for you.")).toBeVisible();
    await page.getByRole("link", { name: "Review in Approvals" }).click();
    await page
      .getByRole("list", { name: "Pending approvals" })
      .getByRole("button", { name: /^Add 'Call parents'/ })
      .click();
    const add = page.getByRole("article", {
      name: "Add 'Call parents' 6:00 PM–6:30 PM on Saturdays",
    });
    await expect(add.getByText("Routine change")).toBeVisible();
    await add.getByRole("button", { name: "Approve" }).click();
    await expect(add).toBeHidden();

    await page.goto("/settings/routine");
    await page.getByRole("radio", { name: "Sat", exact: true }).check({ force: true });
    await expect(
      page.getByRole("list", { name: "Saturday routine" }).getByText("Call parents"),
    ).toBeVisible();
  });

  test("a habit keeps its days and time", async ({ authedPage: page }) => {
    await page.goto("/habits");
    await page.getByRole("button", { name: "New habit" }).first().click();
    const dialog = page.getByRole("dialog", { name: "New habit" });
    await dialog.getByLabel("Title").fill("Long walk");
    await dialog.getByRole("checkbox", { name: "Sat", exact: true }).check();
    await dialog.getByRole("checkbox", { name: "Sun", exact: true }).check();
    await dialog.getByLabel("Time of day").fill("07:00");
    await dialog.getByRole("button", { name: "Add habit" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Weekends · 7:00 AM")).toBeVisible();
  });
});
