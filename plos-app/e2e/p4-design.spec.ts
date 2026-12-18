/**
 * Phase 4 — design system page (IMPLEMENTATION-PLAN 4.1–4.2). Checks axe in
 * both themes and the overlay behaviour DESIGN §8.15–§8.16 and §11.3 require:
 * focus moves in, stays trapped, Esc closes, focus returns to the opener.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settle } from "./support/settle";

async function expectMainAxeClean(page: Page) {
  await settle(page);
  const results = await new AxeBuilder({ page })
    .include("main")
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const blocking = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
}

test.describe("Design system page @mobile", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/_design");
    await expect(page.getByRole("heading", { level: 1, name: "Design system" })).toBeVisible();
  });

  for (const theme of ["Light", "Dark"] as const) {
    test(`has no serious accessibility violations in the ${theme.toLowerCase()} theme`, async ({
      page,
    }) => {
      await page.getByRole("group", { name: "Theme" }).getByRole("button", { name: theme }).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme.toLowerCase());
      await expectMainAxeClean(page);
    });
  }

  test("dialog: focus starts on the first field, is trapped, Esc closes and focus returns", async ({
    page,
  }) => {
    const opener = page.getByRole("button", { name: "Open dialog" });
    await opener.click();
    const dialog = page.getByRole("dialog", { name: "New task" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Title")).toBeFocused();

    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    }

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test("dialog with unsaved changes asks before discarding", async ({ page }) => {
    await page.getByRole("button", { name: "Open dialog" }).click();
    await page.getByRole("dialog", { name: "New task" }).getByLabel("Title").fill("Draft");
    await page.keyboard.press("Escape");

    const confirm = page.getByRole("alertdialog", { name: "Discard changes?" });
    await expect(confirm).toBeVisible();
    await expect(confirm.getByRole("button", { name: "Keep editing" })).toBeFocused();
    await confirm.getByRole("button", { name: "Keep editing" }).click();
    await expect(page.getByRole("dialog", { name: "New task" })).toBeVisible();

    await page.keyboard.press("Escape");
    await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
    await expect(page.getByRole("dialog", { name: "New task" })).toBeHidden();
  });

  test("destructive confirmation focuses the safe choice", async ({ page }) => {
    await page.getByRole("button", { name: "Delete item" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Delete 'Plot loan prepayment'?" });
    await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Delete item" })).toBeFocused();
  });

  test("menu works with the keyboard and returns focus", async ({ page }) => {
    const trigger = page.getByRole("button", { name: "Open menu" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    const moveUp = menu.getByRole("menuitem", { name: "Move up" });
    const moveDown = menu.getByRole("menuitem", { name: "Move down" });

    // Radix focuses the first item only while it believes the keyboard is in use, and
    // any pointer event (the touch-emulated Pixel 7 profile sends them) clears that.
    // Then focus stays on the menu itself, and the first ArrowDown reaches the first
    // item. Either start is correct keyboard behaviour; both must reach the items.
    const focusedIn = (locator: typeof menu) =>
      locator.evaluate((el) => el.contains(document.activeElement));
    await expect.poll(() => focusedIn(menu)).toBe(true);
    for (let presses = 0; presses < 2; presses++) {
      if (await moveDown.evaluate((el) => el === document.activeElement)) break;
      await page.keyboard.press("ArrowDown");
      // Each press lands on an item; wait for it before deciding whether to press again.
      await expect
        .poll(async () => (await focusedIn(moveUp)) || (await focusedIn(moveDown)))
        .toBe(true);
    }
    await expect(moveDown).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("side panel and sheet close with Esc and return focus", async ({ page }) => {
    for (const [button, title] of [
      ["Open side panel", "Task details"],
      ["Open sheet", "Capture"],
    ] as const) {
      const opener = page.getByRole("button", { name: button });
      await opener.click();
      await expect(page.getByRole("dialog", { name: title })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog", { name: title })).toBeHidden();
      await expect(opener).toBeFocused();
    }
  });

  test("score control: one tab stop, arrow keys change the value", async ({ page }) => {
    const group = page.getByRole("group", { name: "Health score" });
    const seven = group.getByRole("radio", { name: "7 out of 10" });
    await expect(seven).toBeChecked();
    await seven.focus();
    await page.keyboard.press("ArrowRight");
    await expect(group.getByRole("radio", { name: "8 out of 10" })).toBeChecked();
  });

  test("money input shows Indian grouping and keeps the API value", async ({ page }) => {
    const amount = page.getByLabel("Amount");
    await expect(amount).toHaveValue("1,85,000");
    await amount.fill("250000.5");
    await amount.blur();
    await expect(amount).toHaveValue("2,50,000.50");
    await expect(page.getByText("Saved as 250000.50")).toBeVisible();
  });

  test("charts have a text summary and an exact-value table", async ({ page }) => {
    const figure = page.locator("figure").filter({ hasText: "Spending was ₹12,000 over" });
    await expect(figure.getByRole("img", { name: /Spending was ₹12,000 over/ })).toBeVisible();
    await figure.getByRole("button", { name: "Show as table" }).click();
    const table = figure.getByRole("table");
    await expect(table.getByRole("row", { name: /Nov/ })).toContainText("₹72,000");
    await expect(figure.getByRole("button", { name: "Show as chart" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});
