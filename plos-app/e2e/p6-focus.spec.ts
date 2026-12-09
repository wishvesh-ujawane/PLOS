/**
 * 6.7 Focus + visions. PRD FR-BRD-05..06: set a 90-day focus and see day X
 * of 90; add a vision without an image. Image upload needs Storage and is
 * covered by integration tests.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

test.describe("Focus and visions", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("set a 90-day focus and add a vision", async ({ authedPage: page }) => {
    await page.goto("/board");
    const focus = page.getByRole("region", { name: "90-day Focus" });
    await expect(focus.getByText("No focus set.", { exact: false })).toBeVisible();

    await focus.getByRole("button", { name: "Set a 90-day focus" }).click();
    const dialog = page.getByRole("dialog", { name: "Set a 90-day focus" });
    await dialog.getByLabel("Focus").fill("Ship PLOS v2");
    await dialog.getByLabel("Why it matters").fill("One place for my whole life");
    await dialog.getByRole("button", { name: "Start focus" }).click();
    await expect(dialog).toBeHidden();

    await expect(focus.getByText("Ship PLOS v2")).toBeVisible();
    await expect(focus.getByText(/^Day 1 of 90 · ends/)).toBeVisible();
    await expect(focus.getByRole("progressbar", { name: "90-day focus" })).toHaveAttribute(
      "aria-valuenow",
      "1",
    );

    const board = page.getByRole("region", { name: "Vision board" });
    await board.getByRole("button", { name: "Add vision" }).click();
    const vd = page.getByRole("dialog", { name: "Add vision" });
    await vd.getByLabel("Title").fill("Trip to Japan");
    await vd.getByLabel("Emoji").fill("🗾");
    await vd.getByRole("button", { name: "Add vision" }).click();
    await expect(vd).toBeHidden();
    await expect(
      board.getByRole("list", { name: "Visions" }).getByText("Trip to Japan"),
    ).toBeVisible();

    await settle(page);
    const results = await new AxeBuilder({ page })
      .include("section[aria-labelledby='focus-card']")
      .include("section[aria-labelledby='vision-board']")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);

    await focus.getByRole("button", { name: "Focus options" }).click();
    await page.getByRole("menuitem", { name: "Mark completed" }).click();
    await expect(focus.getByRole("button", { name: "Set a 90-day focus" })).toBeVisible();
  });
});
