/**
 * 6.6 Goals (v2; replaces the v1 m06 spec). PRD FR-GOL-01..02: a manual goal
 * with values, grouped by pillar, with progress; complete it.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";

test.describe("Goals", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("create a measured goal, see its progress and complete it", async ({ authedPage: page }) => {
    await page.goto("/goals");
    await expect(page.getByRole("heading", { level: 1, name: "Goals" })).toBeVisible();
    await expect(page.getByText("No goals yet.")).toBeVisible();

    await page.getByRole("button", { name: "New goal" }).first().click();
    const dialog = page.getByRole("dialog", { name: "New goal" });
    await dialog.getByLabel("Title").fill("Read 12 books");
    await dialog.getByLabel("Pillar").selectOption({ label: "Learning" });
    await dialog.getByLabel("Target value").fill("12");
    await dialog.getByLabel("Current value").fill("3");
    await dialog.getByLabel("Unit").fill("books");
    await dialog.getByRole("button", { name: "Add goal" }).click();
    await expect(dialog).toBeHidden();

    const learning = page.getByRole("list", { name: "Learning goals" });
    await expect(learning.getByText("Read 12 books")).toBeVisible();
    await expect(learning.getByText("3 of 12 books")).toBeVisible();
    await expect(
      learning.getByRole("progressbar", { name: "Read 12 books progress" }),
    ).toHaveAttribute("aria-valuenow", "25");

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);

    await page.getByRole("button", { name: "More for 'Read 12 books'" }).click();
    await page.getByRole("menuitem", { name: "Mark complete" }).click();
    await expect(learning.getByText("Done", { exact: true })).toBeVisible();
  });
});
