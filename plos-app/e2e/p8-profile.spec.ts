/**
 * 8.9 About me (PRD §7.21): facts from data, a life event, the owner's notes
 * with history and restore.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

test.describe("About me", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("shows facts, adds a life event, saves notes and restores a version", async ({
    authedPage: page,
  }) => {
    await page.goto("/settings");
    await page.getByRole("link", { name: "About me", exact: true }).click();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.getByRole("heading", { level: 1, name: "About me" })).toBeVisible();
    const basics = page.getByRole("region", { name: "Basics" });
    await expect(basics.getByText(/^Work week: Mon–Fri: work from office/)).toBeVisible();

    await page.getByRole("button", { name: "Add life event" }).click();
    const dialog = page.getByRole("dialog", { name: "Add life event" });
    await dialog.getByLabel("What happened").fill("Our second child was born");
    await dialog.getByLabel("Kind").selectOption({ label: "Family" });
    await dialog.getByRole("button", { name: "Add event" }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole("list", { name: "Life events" }).getByText("Our second child was born"),
    ).toBeVisible();
    await expect(basics.getByText(/^Latest life event: Our second child was born/)).toBeVisible();

    // The life event makes the (fake) AI rewrite Basics after the response (FR-PRF-06).
    await expect(async () => {
      await page.reload();
      await expect(
        page.getByRole("region", { name: "Basics" }).getByText(/^You keep basics in view/),
      ).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    await expect(
      page.getByRole("region", { name: "Basics" }).getByText(/^Updated by AI/),
    ).toBeVisible();

    const notes = basics.getByLabel("My notes");
    await notes.fill("Two kids now; mornings are for school runs.");
    await basics.getByRole("heading", { name: "Basics" }).click();
    await expect(basics.getByText("Saved")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("region", { name: "Basics" }).getByLabel("My notes")).toHaveValue(
      "Two kids now; mornings are for school runs.",
    );

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
    ).toEqual([]);

    // Change the notes again, then restore the first version from History.
    const basicsAgain = page.getByRole("region", { name: "Basics" });
    await basicsAgain.getByLabel("My notes").fill("Changed my mind.");
    await basicsAgain.getByRole("heading", { name: "Basics" }).click();
    await expect(basicsAgain.getByText("Saved")).toBeVisible();
    await basicsAgain.getByRole("button", { name: "History of 'Basics'" }).click();
    const panel = page.getByRole("dialog", { name: "History: Basics" });
    // Newest first: your second notes, your first notes, the AI summary.
    await expect(panel.getByRole("listitem")).toHaveCount(3);
    await expect(panel.getByText(/^Written from your latest facts and notes\./)).toBeVisible();
    await panel
      .getByRole("listitem")
      .nth(1)
      .getByRole("button", { name: "Restore this version" })
      .click();
    await expect(page.getByText("Restored version 3")).toBeVisible();
    await expect(page.getByRole("region", { name: "Basics" }).getByLabel("My notes")).toHaveValue(
      "Two kids now; mornings are for school runs.",
    );
  });
});
