/**
 * Library (PRD FR-LIB-01..03): record a decision, find it again, read and edit an item,
 * and turn an Inbox item into a note.
 */
import AxeBuilder from "@axe-core/playwright";
import type { APIRequestContext } from "@playwright/test";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

async function addNote(request: APIRequestContext, data: Record<string, unknown>): Promise<string> {
  const res = await request.post("/api/notes", { data });
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { data: { id: string } }).data.id;
}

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
    const reading = page.getByRole("region", { name: "Rent for one more year" });
    await expect(reading.getByText("Flexibility matters more")).toBeVisible();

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
    await addNote(authedRequest, { title: "Tide tables" });
    // Arrive from another page, so that Back stays in the app.
    await page.goto("/inbox");
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Library" })
      .click();
    await page.getByRole("button", { name: /^Tide tables/ }).click();
    const pane = page.getByRole("region", { name: "Tide tables" });
    await pane.getByRole("button", { name: "Edit" }).click();
    const title = pane.getByRole("textbox", { name: "Title" });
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
    await expect(page.getByText("No item selected.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Tide tables/ })).toBeVisible();
  });

  test("an item is read beside the list and edited in place", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const id = await addNote(authedRequest, {
      kind: "RESOURCE",
      title: "Tide tables",
      url: "https://example.com/tides",
      body: "## Spring tides\n\nHigh water at six.",
      useWithAi: false,
    });
    await addNote(authedRequest, { title: "Book list" });
    await page.goto(`/library?item=${id}`);
    const pane = page.getByRole("region", { name: "Tide tables" });
    await expect(page.getByRole("list", { name: "Library items" })).toBeVisible();
    await expect(pane.getByRole("heading", { name: "Spring tides" })).toBeVisible();
    await expect(pane.getByRole("link", { name: /example\.com\/tides/ })).toHaveAttribute(
      "target",
      "_blank",
    );
    await expect(pane.getByText(/Don't use with AI is on/)).toBeVisible();

    await pane.getByRole("button", { name: "Edit" }).click();
    const text = pane.getByRole("textbox", { name: /Why it's worth keeping/ });
    await expect(pane.getByRole("textbox", { name: "Title" })).toBeFocused();
    await text.fill("High water at seven.");

    // Turning the tablet, or as narrow as a phone and back: the same form.
    await page.setViewportSize({ width: 600, height: 900 });
    const sheet = page.getByRole("dialog", { name: "Tide tables" });
    await expect(sheet.getByRole("textbox", { name: /Why it's worth keeping/ })).toHaveValue(
      "High water at seven.",
    );
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const ask = page.getByRole("alertdialog", { name: "Discard changes?" });
    const nav = page.getByRole("navigation", { name: "Main navigation" });
    for (const leave of [
      () => page.getByRole("button", { name: /^Book list/ }).click(),
      () => nav.getByRole("link", { name: "Habits" }).click(),
    ]) {
      await leave();
      await ask.getByRole("button", { name: "Keep editing" }).click();
      await expect(text).toHaveValue("High water at seven.");
    }

    await pane.getByRole("button", { name: "Save" }).click();
    await expect(pane.getByText("High water at seven.")).toBeVisible();
    await expect(pane.getByRole("button", { name: "Edit" })).toBeFocused();

    await pane.getByRole("button", { name: "Edit" }).click();
    await text.fill("Never mind.");
    await pane.getByRole("button", { name: "Cancel" }).click();
    await ask.getByRole("button", { name: "Discard" }).click();
    await expect(pane.getByText("High water at seven.")).toBeVisible();

    await page.setViewportSize({ width: 320, height: 640 });
    await expect(sheet.getByText("High water at seven.")).toBeVisible();
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(sideways).toBeLessThanOrEqual(0);
  });

  test("a link opens an item the filter hides, and deleting moves to the next row", async ({
    authedPage: page,
    authedRequest,
  }) => {
    for (const title of ["Apple trees", "Tide tables", "Book list"]) {
      await addNote(authedRequest, { title });
    }
    await page.goto("/library");
    const show = page.getByRole("group", { name: "Show" });
    await show.getByText("Decisions", { exact: true }).click();
    await expect(page.getByText("Nothing found.")).toBeVisible();

    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog", { name: "Command palette" });
    await palette.getByRole("combobox").fill("tide");
    await palette.getByRole("option", { name: /Tide tables.*Library/ }).click();
    const pane = page.getByRole("region", { name: "Tide tables" });
    await expect(pane.getByRole("button", { name: "Edit" })).toBeVisible();
    await expect(show.getByRole("radio", { name: "Decisions" })).toBeChecked();

    await show.getByText("All", { exact: true }).click();
    await expect(page.getByRole("button", { name: /^Apple trees/ })).toBeVisible();
    await pane.getByRole("button", { name: "Delete" }).click();
    await page
      .getByRole("alertdialog", { name: "Delete 'Tide tables'?" })
      .getByRole("button", { name: "Delete" })
      .click();
    await expect(page.getByText("No item selected.")).toBeVisible();
    await expect(page).toHaveURL(/\/library$/);
    await expect(page.getByRole("button", { name: /^Apple trees/ })).toBeFocused();

    await page.goto("/library?item=nothing");
    await expect(page.getByText("This item doesn't exist or was deleted.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Book list/ })).toBeVisible();
  });
});

test("a phone reads an item in a sheet @mobile", async ({
  authedPage: page,
  authedRequest,
  isMobile,
}) => {
  test.skip(!isMobile, "phone layout");
  await addNote(authedRequest, { title: "Tide tables", body: "High water at six." });
  await page.goto("/library");
  await page.getByRole("button", { name: /^Tide tables/ }).click();
  const sheet = page.getByRole("dialog", { name: "Tide tables" });
  await expect(sheet.getByText("High water at six.")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
});
