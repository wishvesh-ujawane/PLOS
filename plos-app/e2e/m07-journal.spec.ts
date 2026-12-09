/**
 * 6.5 Daily entry and journal (v2; replaces the v1 m07 spec). PRD
 * FR-JRN-01..03, DESIGN §14.4: autosave of the daily entry and the rich-text
 * journal, kept after a reload; the recent-days list.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

test.describe("Journal", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("daily entry and journal autosave and survive a reload", async ({ authedPage: page }) => {
    await page.goto("/journal");
    await expect(page.getByRole("heading", { level: 1, name: "Journal" })).toBeVisible();

    await page.getByLabel("One Thing", { exact: true }).fill("Finish the journal rebuild");
    await page.getByLabel("What I did").fill("Wrote the autosave");
    const entry = page.getByRole("region", { name: "Daily entry" });
    await expect(entry.getByRole("status")).toHaveText("Saved");

    const editor = page.getByRole("textbox", { name: "Journal" });
    await editor.click();
    await page.keyboard.type("Calm day. ");
    await page.getByRole("button", { name: "Bold" }).click();
    await page.keyboard.type("Good focus");
    const journal = page.getByRole("region", { name: "Journal" });
    await expect(journal.getByRole("status")).toHaveText("Saved");

    await page.reload();
    await expect(page.getByLabel("One Thing", { exact: true })).toHaveValue(
      "Finish the journal rebuild",
    );
    await expect(page.getByRole("textbox", { name: "Journal" }).locator("strong")).toHaveText(
      "Good focus",
    );
    await expect(page.getByRole("list", { name: "Recent days" })).toContainText(
      "One Thing: Finish the journal rebuild",
    );

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
  });
});
