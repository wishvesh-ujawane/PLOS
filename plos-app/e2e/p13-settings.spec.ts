/**
 * 13.1–13.4 Settings completion (DESIGN §14.13; PRD FR-DAT-01..03): every
 * section is reachable; the System page and its old addresses open; the export downloads and
 * restores in the browser; pillars reorder; deleting the account asks for the
 * typed word first (the E2E account itself is never deleted).
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

test.describe("Settings: data, diagnostics, pillars", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("every section, diagnostics, export and restore, pillar order, delete confirmation", async ({
    authedPage: page,
  }) => {
    await page.goto("/settings");
    for (const link of [
      "Pillars",
      "Notifications",
      "Connections",
      "Memory",
      "Profile & routine",
      "Imports & mappings",
      "System",
      "Data & account",
    ]) {
      await expect(page.getByRole("link", { name: link, exact: true })).toBeVisible();
    }

    // Opening a sub-page in-app reuses the overview's cached /api/me; it must not crash.
    await expect(page.getByRole("region", { name: "Account" }).getByText(/@/)).toBeVisible();
    await page.getByRole("link", { name: "Profile & routine", exact: true }).click();
    await expect(page.getByRole("region", { name: "Work week" }).getByRole("combobox")).toHaveCount(
      7,
    );
    await page.getByRole("link", { name: "All settings" }).click();
    await page.getByRole("link", { name: "Memory", exact: true }).click();
    await expect(page.getByRole("switch", { name: "Let AI learn from journal" })).toBeVisible();
    await page.goto("/settings");

    await page.getByRole("link", { name: "System", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "System" })).toBeVisible();
    const sections = page.getByRole("navigation", { name: "System sections" });
    const current = sections.locator('[aria-current="page"]');
    await expect(current).toHaveText("System health");
    const checks = page.getByRole("list", { name: "Health checks" });
    await expect(checks.getByRole("listitem")).toHaveCount(8);
    // The E2E server has no email key, so that check is Off with its fix hint.
    const email = checks.getByRole("listitem").filter({ hasText: "Email" });
    await expect(email).toContainText("Off");
    await expect(email).toContainText("RESEND_API_KEY");
    await expect(page.getByText("No failures.")).toBeVisible();
    await page.getByRole("link", { name: "AI usage by feature" }).click();
    await expect(current).toHaveText("AI usage");
    await expect(page.getByLabel("Month")).toBeVisible();
    await sections.getByRole("link", { name: "Success metrics" }).click();
    await expect(page.getByRole("region", { name: "Adoption" })).toBeVisible();
    await sections.getByRole("link", { name: "AI model" }).click();
    await expect(page.getByRole("region", { name: "AI model" })).toBeVisible();
    await expect(page).toHaveURL(/\/settings\/system\?tab=model$/);

    // The four pages it replaced: bookmarks and the phone app's links still work.
    for (const [old, tab] of [
      ["/settings/diagnostics", "System health"],
      ["/settings/metrics", "Success metrics"],
      ["/settings/ai-usage", "AI usage"],
      ["/settings/ai", "AI model"],
    ] as const) {
      await page.goto(old);
      await expect(page).toHaveURL(/\/settings\/system/);
      await expect(current).toHaveText(tab);
    }

    // Pillar order: move the first pillar down, then back.
    await page.goto("/settings/pillars");
    const order = page.getByRole("list", { name: "Pillar order" });
    const first = (await order.getByRole("listitem").first().innerText()).trim();
    await order.getByRole("button", { name: `Move ${first} down` }).click();
    await expect(order.getByRole("listitem").nth(1)).toContainText(first);
    await order.getByRole("button", { name: `Move ${first} up` }).click();
    await expect(order.getByRole("listitem").first()).toContainText(first);

    // Export, then restore that file.
    await page.goto("/settings/data");
    await expect(page.getByRole("heading", { level: 1, name: "Data & account" })).toBeVisible();
    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download my data" }).click();
    const saved = await download;
    expect(saved.suggestedFilename()).toMatch(/^plos-export-\d{4}-\d{2}-\d{2}\.json$/);
    const file = test.info().outputPath("plos-export.json");
    await saved.saveAs(file);

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
    ).toEqual([]);

    await page.locator('input[type="file"]').setInputFiles(file);
    const restore = page.getByRole("alertdialog", { name: "Replace all your data?" });
    await restore.getByRole("button", { name: "Restore" }).click();
    await expect(restore.getByText("Type RESTORE to confirm.")).toBeVisible();
    await restore.getByLabel("Type RESTORE to confirm").fill("RESTORE");
    await restore.getByRole("button", { name: "Restore" }).click();
    await expect(page.getByText(/^Restored [\d,]+ items\.$/)).toBeVisible();

    // Delete account: the typed word is required; cancel instead.
    await page.getByRole("button", { name: "Delete my account" }).click();
    const del = page.getByRole("alertdialog", { name: "Delete your account?" });
    await del.getByLabel("Password").fill("not-the-password");
    await del.getByRole("button", { name: "Delete account" }).click();
    await expect(del.getByText("Type DELETE to confirm.")).toBeVisible();
    await del.getByRole("button", { name: "Cancel" }).click();
    await expect(del).toBeHidden();
  });
});
