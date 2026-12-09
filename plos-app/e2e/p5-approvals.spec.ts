/**
 * Phase 5 — approvals inbox (IMPLEMENTATION-PLAN 5.2). Actions are only
 * proposed server-side by the AI, so this covers the empty inbox, the nav
 * entry and accessibility; the decision flows are covered by integration tests.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

test.describe("Approvals", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("empty inbox is reachable from the sidebar and accessible", async ({ authedPage: page }) => {
    await page.goto("/tasks");
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    await nav.getByRole("link", { name: /^Approvals/ }).click();
    await expect(page).toHaveURL(/\/approvals$/);
    await expect(page.getByRole("heading", { level: 1, name: "Approvals" })).toBeVisible();
    await expect(page.getByText("Nothing waiting for you.")).toBeVisible();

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
