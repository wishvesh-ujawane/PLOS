/**
 * Library (PRD FR-LIB-01..03): record a decision, find it again, and turn an
 * Inbox item into a note.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

test.describe("Library", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("records a decision and files an Inbox item", async ({
    authedPage: page,
    authedRequest,
  }) => {
    await page.goto("/library");
    await expect(page.getByText("Your Library is empty.")).toBeVisible();

    await page.getByRole("button", { name: "New item" }).first().click();
    const dialog = page.getByRole("dialog", { name: "New Library item" });
    await dialog.getByText("Decision", { exact: true }).first().click();
    await dialog
      .getByRole("textbox", { name: "Decision", exact: true })
      .fill("Rent for one more year");
    await dialog.getByLabel("Why this one").fill("Flexibility matters more");
    await dialog.getByRole("button", { name: "Add to Library" }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole("searchbox", { name: "Search the Library" }).fill("flexibility");
    await page.getByText("Rent for one more year").click();
    const edit = page.getByRole("dialog", { name: "Edit Library item" });
    await expect(edit.getByLabel("Why this one")).toHaveValue("Flexibility matters more");

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);

    const res = await authedRequest.post("/api/inbox", { data: { content: "Read about tides" } });
    expect(res.ok()).toBe(true);
    await page.goto("/inbox");
    await page.getByText("Read about tides").first().click();
    await page.getByRole("button", { name: "To Library" }).click();
    const filing = page.getByRole("dialog", { name: "New Library item" });
    await filing.getByRole("button", { name: "Add to Library" }).click();
    await expect(filing).toBeHidden();
    await page.goto("/library");
    await expect(page.getByText("Read about tides")).toBeVisible();
  });

  test("Back asks before it throws away what was typed in an item", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const res = await authedRequest.post("/api/notes", { data: { title: "Tide tables" } });
    expect(res.ok()).toBe(true);
    // Arrive from another page, so that Back stays in the app.
    await page.goto("/inbox");
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Library" })
      .click();
    await page.getByRole("button", { name: /^Tide tables/ }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Library item" });
    const title = dialog.getByRole("textbox", { name: "Title" });
    await title.fill("Tide tables for June");

    const ask = page.getByRole("alertdialog", { name: "Discard changes?" });
    await page.goBack();
    await expect(ask).toBeVisible();
    await expect(page).toHaveURL(/\/library\?item=/);
    await page.goBack();
    await expect(ask).toBeVisible();
    await expect(page).toHaveURL(/\/library\?item=/);
    await ask.getByRole("button", { name: "Keep editing" }).click();
    await expect(title).toHaveValue("Tide tables for June");

    await page.goBack();
    await ask.getByRole("button", { name: "Discard" }).click();
    await expect(page).toHaveURL(/\/library$/);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Tide tables/ })).toBeVisible();
  });
});
