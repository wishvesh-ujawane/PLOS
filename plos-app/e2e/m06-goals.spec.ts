/**
 * 6.6 Goals (v2; replaces the v1 m06 spec). PRD FR-GOL-01..03: a manual goal
 * with values and "done when" criteria (F7), grouped by pillar, with progress;
 * tick every criterion and complete it from there.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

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
    await dialog.getByLabel("Done when").fill("Finish 6 novels\nFinish 6 non-fiction books");
    await dialog.getByRole("button", { name: "Add goal" }).click();
    await expect(dialog).toBeHidden();

    const learning = page.getByRole("list", { name: "Learning goals" });
    await expect(learning.getByText("Read 12 books")).toBeVisible();
    await expect(learning.getByText("3 of 12 books")).toBeVisible();
    await expect(learning.getByText("0 of 2 criteria met")).toBeVisible();
    await expect(
      learning.getByRole("progressbar", { name: "Read 12 books progress" }),
    ).toHaveAttribute("aria-valuenow", "25");

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);

    await page.getByRole("button", { name: "More for 'Read 12 books'" }).click();
    await page.getByRole("menuitem", { name: "Criteria" }).click();
    const criteria = page.getByRole("dialog", { name: "Done when: Read 12 books" });
    await criteria.getByLabel("New criterion").fill("Write a short note on each");
    await criteria.getByRole("button", { name: "Add" }).click();
    await criteria.getByRole("button", { name: "Remove 'Write a short note on each'" }).click();
    await expect(criteria.getByText("Write a short note on each")).toHaveCount(0);
    await criteria.getByRole("checkbox", { name: "Finish 6 novels" }).click({ force: true });
    await expect(criteria.getByText("1 of 2")).toBeVisible();
    await criteria
      .getByRole("checkbox", { name: "Finish 6 non-fiction books" })
      .click({ force: true });
    await expect(criteria.getByText("Every criterion is met. Mark the goal done?")).toBeVisible();
    await criteria.getByRole("button", { name: "Mark goal done" }).click();
    await expect(criteria).toBeHidden();
    await expect(learning.getByText("Done", { exact: true })).toBeVisible();
    await expect(learning.getByText("2 of 2 criteria met")).toBeVisible();
  });
});
