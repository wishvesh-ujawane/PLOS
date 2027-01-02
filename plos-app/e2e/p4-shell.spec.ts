/**
 * Phase 4 — app shell (IMPLEMENTATION-PLAN 4.5–4.6). Desktop: sidebar,
 * palette, shortcuts, capture, banners, skip link, focus after navigation and
 * full-page axe. Pixel 7: tab bar, More sheet, capture sheet.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settle } from "./support/settle";

async function expectPageAxeClean(page: Page) {
  await settle(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const blocking = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
}

test.describe("App shell — desktop", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("shell and design page have no serious accessibility violations", async ({ page }) => {
    await page.goto("/_design");
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeVisible();
    await expectPageAxeClean(page);
  });

  test("skip link is the first stop and moves focus to the content", async ({ page }) => {
    await page.goto("/_design");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main")).toBeFocused();
  });

  test("sidebar navigates, marks the current page and focuses its heading", async ({ page }) => {
    await page.goto("/_design");
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    await nav.getByRole("link", { name: "Tasks" }).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect(nav.getByRole("link", { name: "Tasks" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    await expect(nav.getByRole("link", { name: "Backlog" })).toHaveCount(0);
  });

  test("the Pillars group opens each pillar, folds away and is remembered", async ({ page }) => {
    await page.goto("/_design");
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    const pillars = nav.getByRole("list", { name: "Pillars" }).getByRole("link");
    await expect(pillars).toHaveCount(8);
    await expect(pillars.first()).toHaveAccessibleName("Finance pillar");
    await nav.getByRole("link", { name: "Home pillar" }).click();
    await expect(page).toHaveURL(/\/pillars\/home$/);
    await expect(nav.getByRole("link", { name: "Home pillar" })).toHaveAttribute(
      "aria-current",
      "page",
    );

    // Folded, only the pillar you are on stays.
    await nav.getByRole("button", { name: "Pillars" }).click();
    await expect(pillars).toHaveCount(1);
    await page.reload();
    await expect(pillars).toHaveCount(1);
    await expect(nav.getByRole("button", { name: "Pillars" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    // The last destination can be reached at any height.
    await nav.getByRole("link", { name: /^Approvals/ }).click();
    await expect(page).toHaveURL(/\/approvals$/);
  });

  test("sidebar collapse is remembered @desktop", async ({ page }) => {
    await page.goto("/_design");
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    const sidebar = page.getByRole("complementary", { name: "Main" });
    await expect(sidebar).toHaveCSS("width", "64px");
    await page.reload();
    await expect(page.getByRole("complementary", { name: "Main" })).toHaveCSS("width", "64px");
    await page.getByRole("button", { name: "Expand sidebar" }).click();
    await expect(page.getByRole("complementary", { name: "Main" })).toHaveCSS("width", "240px");
  });

  test("command palette opens with Ctrl K and jumps by keyboard", async ({ page }) => {
    await page.goto("/_design");
    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await expect(palette).toBeVisible();
    await page.keyboard.type("Financ");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/finance(\?|$)/);
    await expect(palette).toBeHidden();
  });

  test("G then T navigates; single letters are ignored while typing", async ({ page }) => {
    await page.goto("/_design");
    await page.getByLabel("Title", { exact: true }).focus();
    await page.keyboard.type("gt");
    await expect(page).toHaveURL(/\/_design$/);
    await page.locator("#main").focus();
    await page.keyboard.press("g");
    await page.keyboard.press("t");
    await expect(page).toHaveURL(/\/tasks$/);
  });

  test("C opens capture and saves a task", async ({ page }) => {
    await page.goto("/_design");
    await page.locator("#main").focus();
    await page.keyboard.press("c");
    const field = page.getByLabel("What's on your mind?");
    await expect(field).toBeFocused();
    await field.fill("Renew the car insurance");
    await page.keyboard.press("Enter");
    // Below 1024 px Enter starts a new line, as in chat, and the button saves (DESIGN §14.3).
    if (page.viewportSize()!.width < 1024) {
      await expect(field).toHaveValue("Renew the car insurance\n");
      await page
        .locator("form")
        .filter({ has: field })
        .getByRole("button", { name: "Capture" })
        .click();
    }
    await expect(page.getByText("Captured to Inbox")).toBeVisible();
    await page.goto("/inbox");
    await expect(page.getByText("Renew the car insurance")).toBeVisible();
  });

  test("offline banner appears and clears", async ({ page, context }) => {
    await page.goto("/_design");
    await context.setOffline(true);
    await expect(page.getByText("You're offline. Changes can't be saved.")).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByText("You're offline. Changes can't be saved.")).toBeHidden();
  });

  test("data region shows loading, empty and error states", async ({ page }) => {
    await page.goto("/_design");
    const section = page.getByRole("region", { name: "Data regions" });
    const states = section.getByRole("group", { name: "Region state" });
    await states.getByRole("button", { name: "Empty" }).click();
    await expect(section.getByText("No tasks for today.")).toBeVisible();
    await states.getByRole("button", { name: "Error" }).click();
    await expect(section.getByRole("button", { name: "Try again" })).toBeVisible();
    await states.getByRole("button", { name: "Loading" }).click();
    await expect(section.getByRole("status").filter({ hasText: "Loading tasks" })).toBeAttached();
    await states.getByRole("button", { name: "Data" }).click();
    await expect(section.getByText("Pay rent")).toBeVisible();
  });
});

test.describe("App shell — mobile @mobile", () => {
  test.skip(({ isMobile }) => !isMobile, "mobile layout");

  test("tab bar replaces the sidebar and More lists every destination", async ({ page }) => {
    await page.goto("/_design");
    await expect(page.getByRole("complementary", { name: "Main" })).toBeHidden();
    const tabs = page.getByRole("navigation", { name: "Main navigation" });
    for (const name of ["Board", "Today", "Capture", "Chat", "More"]) {
      await expect(
        tabs.getByRole(name === "Capture" || name === "More" ? "button" : "link", { name }),
      ).toBeVisible();
    }
    await tabs.getByRole("button", { name: "More" }).click();
    const sheet = page.getByRole("dialog", { name: "More" });
    await expect(sheet.getByRole("list", { name: "Pillars" }).getByRole("link")).toHaveCount(8);
    await sheet.getByRole("link", { name: "Finance", exact: true }).click();
    await expect(page).toHaveURL(/\/finance(\?|$)/);
    await expect(sheet).toBeHidden();
  });

  test("capture opens as a sheet", async ({ page }) => {
    await page.goto("/_design");
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("button", { name: "Capture" })
      .click();
    await expect(page.getByRole("dialog", { name: "Capture" })).toBeVisible();
    await expect(page.getByLabel("What's on your mind?")).toBeFocused();
  });

  test("mobile shell has no serious accessibility violations", async ({ page }) => {
    await page.goto("/_design");
    await expectPageAxeClean(page);
  });
});
