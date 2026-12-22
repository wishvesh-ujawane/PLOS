/**
 * 6.5 Daily entry and journal (v2; replaces the v1 m07 spec). PRD
 * FR-JRN-01..03, DESIGN §14.4: autosave of the daily entry and the rich-text
 * journal, kept after a reload; the recent-days list.
 */
import AxeBuilder from "@axe-core/playwright";
import { todayIst } from "@/lib/dates";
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
    await page.keyboard.type("Calm day. Good focus");
    for (let i = 0; i < "Good focus".length; i++) await page.keyboard.press("Shift+ArrowLeft");
    await page.getByRole("button", { name: "Bold" }).click();
    await expect(editor.locator("strong")).toHaveText("Good focus");
    // "Saved" may still show from the earlier save, so wait until the bold text is stored.
    await expect
      .poll(async () =>
        JSON.stringify(
          (await page.request.get(`/api/journal/${todayIst()}`).then((r) => r.json())) ?? null,
        ),
      )
      .toMatch(/"bold".*Good focus|Good focus.*"bold"/);
    const journal = page.getByRole("region", { name: "Journal", exact: true });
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

    // D-01: leaving the page and coming back shows the saved day, and adding to it keeps it.
    await page.getByRole("link", { name: "Tasks", exact: true }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();
    await page.goBack();
    const again = page.getByRole("textbox", { name: "Journal" });
    await expect(again).toContainText("Calm day. Good focus");
    await again.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.type(" And a walk");
    await expect(journal.getByRole("status")).toHaveText("Saved");
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Journal" })).toContainText(
      "Calm day. Good focus And a walk",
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
