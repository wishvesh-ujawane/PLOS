/**
 * 6.4 Inbox (v2; replaces the v1 m10 Ideas spec). PRD FR-INB-01..02:
 * capture, park, and turn an item into a task.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

test.describe("Inbox", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("capture, park and turn an item into a task", async ({ authedPage: page }) => {
    await page.goto("/ideas");
    await expect(page).toHaveURL(/\/inbox$/);
    await expect(page.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
    await expect(page.getByText("Inbox zero.")).toBeVisible();

    const field = page.getByLabel("Capture a thought");
    await field.fill("Renew passport");
    await page.locator("#main").getByRole("button", { name: "Capture", exact: true }).click();
    const fresh = page.getByRole("list", { name: "New items" });
    await expect(fresh.getByText("Renew passport")).toBeVisible();
    await field.fill("Learn the ukulele");
    await field.press("Enter");
    await expect(fresh.getByText("Learn the ukulele")).toBeVisible();
    await expect(fresh.getByText("Renew passport")).toBeVisible();

    await page.getByRole("button", { name: "More for 'Learn the ukulele'" }).click();
    await page.getByRole("menuitem", { name: "Park" }).click();
    await expect(fresh.getByText("Learn the ukulele")).toBeHidden();
    await page.getByRole("radio", { name: "Parked" }).check({ force: true });
    await expect(page.getByRole("list", { name: "Parked items" })).toContainText(
      "Learn the ukulele",
    );
    await page.getByRole("radio", { name: "New" }).check({ force: true });

    await fresh.getByRole("button", { name: "To task" }).click();
    await expect(page.getByText("Turned into a task")).toBeVisible();
    await expect(page.getByText("Inbox zero.")).toBeVisible();

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);

    await page.goto("/tasks?view=INBOX");
    await expect(page.getByText("Renew passport")).toBeVisible();
  });
});
