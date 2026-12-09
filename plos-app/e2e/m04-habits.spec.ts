/**
 * 6.3 Habits (v2; replaces the v1 m04 spec). PRD FR-HAB-01, DESIGN §14.3:
 * create a ritual, check off today, the 7-day strip, archive.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

test.describe("Habits", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("create a morning ritual, mark it done and archive it", async ({ authedPage: page }) => {
    await page.goto("/habits");
    await expect(page.getByRole("heading", { level: 1, name: "Habits" })).toBeVisible();
    await expect(page.getByText("No habits yet.")).toBeVisible();

    await page.getByRole("button", { name: "New habit" }).first().click();
    const dialog = page.getByRole("dialog", { name: "New habit" });
    await dialog.getByLabel("Title").fill("Meditate 10 minutes");
    await dialog.getByLabel("Ritual").selectOption("MORNING");
    await dialog.getByRole("button", { name: "Add habit" }).click();
    await expect(dialog).toBeHidden();

    const morning = page.getByRole("list", { name: "Morning ritual" });
    await expect(morning.getByText("Meditate 10 minutes")).toBeVisible();
    await expect(morning.getByText("No streak yet")).toBeVisible();

    // The input is visually hidden behind the round check (DESIGN §8.4).
    await morning
      .getByRole("checkbox", { name: "'Meditate 10 minutes' done today" })
      .check({ force: true });
    await expect(morning.getByText("1-day streak")).toBeVisible();
    const strip = morning.getByRole("group", { name: "Meditate 10 minutes, last 7 days" });
    await expect(strip.getByRole("button", { pressed: true })).toHaveCount(1);

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);

    await page.getByRole("button", { name: "More for 'Meditate 10 minutes'" }).click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await expect(page.getByText("No habits yet.")).toBeVisible();
    await page.getByRole("button", { name: "Show archived" }).click();
    await expect(page.getByRole("list", { name: "Archived" })).toContainText("Meditate 10 minutes");
  });
});
