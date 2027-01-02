/**
 * Library (PRD FR-LIB-01..03): record a decision, find it again, read and edit an item,
 * and turn an Inbox item into a note.
 */
import AxeBuilder from "@axe-core/playwright";
import type { APIRequestContext } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectNoA11yViolations } from "./support/a11y";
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
    await palette.getByRole("option", { name: /^Tide tables/ }).click();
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
  test("a saved link opens from the Inbox and is kept as a resource", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const capture = async (content: string) =>
      expect((await authedRequest.post("/api/inbox", { data: { content } })).ok()).toBe(true);
    await capture("Dodgy javascript:alert(1)");
    await capture("Read https://example.org/flats. Then call.");
    await capture(`Long walk\n${"step ".repeat(120)}\n(https://example.net/walk)`);
    await capture("Tide tables\nhttps://www.example.com/tides");

    await page.goto("/inbox");
    const fresh = page.getByRole("list", { name: "New items" });
    const item = page.getByRole("region", { name: "Captured today" });
    const open = item.getByRole("link", { name: /Open link/ });
    const filing = page.getByRole("dialog", { name: "New Library item" });

    // Only web addresses are links.
    await fresh.getByRole("button", { name: /^Dodgy/ }).click();
    await expect(item.getByText("Dodgy javascript:alert(1)")).toBeVisible();
    await expect(item.getByRole("link")).toHaveCount(0);

    // The row of a long note has only its start; the link is near its end.
    await fresh.getByRole("button", { name: /^Long walk/ }).click();
    await expect(open).toHaveAttribute("href", "https://example.net/walk");

    // Text with a link inside stays a note, word for word.
    await fresh.getByRole("button", { name: /^Read https/ }).click();
    await expect(open).toHaveAttribute("href", "https://example.org/flats");
    await item.getByRole("button", { name: "To Library" }).click();
    await expect(filing.getByRole("radio", { name: "Note" })).toBeChecked();
    await expect(filing.getByRole("textbox", { name: /^Note/ })).toHaveValue(
      "Read https://example.org/flats. Then call.",
    );
    await filing.getByRole("button", { name: "Cancel" }).click();

    await fresh.getByRole("button", { name: /^Tide tables/ }).click();
    await expect(open).toHaveAccessibleName(/Open link.*example\.com.*opens in a new tab/);
    await expect(open).toHaveAttribute("href", "https://www.example.com/tides");
    await expect(open).toHaveAttribute("target", "_blank");
    await expect(open).toHaveAttribute("rel", "noopener noreferrer");

    await item.getByRole("button", { name: "To Library" }).click();
    await expect(filing.getByRole("radio", { name: "Resource" })).toBeChecked();
    await expect(filing.getByRole("textbox", { name: "Title" })).toHaveValue("Tide tables");
    await expect(filing.getByRole("textbox", { name: /^Link/ })).toHaveValue(
      "https://www.example.com/tides",
    );
    await filing.getByRole("button", { name: "Add to Library" }).click();
    await expect(filing).toBeHidden();

    await page.goto("/library");
    const row = page.getByRole("button", { name: /^Tide tables/ });
    await expect(row.getByText("example.com", { exact: true })).toBeVisible();
  });

  test("a long note's late text never reaches another item's Library form", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const capture = async (content: string) => {
      const res = await authedRequest.post("/api/inbox", { data: { content } });
      expect(res.ok()).toBe(true);
      return ((await res.json()) as { data: { id: string } }).data.id;
    };
    const long = await capture(`Long note about walls\n${"paint ".repeat(120)}`);
    await capture("Read about tides");
    // The long note's text takes its time.
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(`**/api/inbox/${long}`, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/inbox");
    const item = page.getByRole("region", { name: "Captured today" });
    const toLibrary = item.getByRole("button", { name: "To Library" });
    await page.getByRole("button", { name: /^Long note about walls/ }).click();
    await toLibrary.click();
    await expect(toLibrary).toHaveAttribute("aria-busy", "true");

    await page.getByRole("button", { name: /^Read about tides/ }).click();
    await toLibrary.click();
    const filing = page.getByRole("dialog", { name: "New Library item" });
    const title = filing.getByRole("textbox", { name: "Title" });
    await expect(title).toHaveValue("Read about tides");
    release();
    // Time for the late answer to arrive and be ignored.
    await page.waitForTimeout(1000);
    await expect(title).toHaveValue("Read about tides");
    await filing.getByRole("button", { name: "Add to Library" }).click();
    await expect(filing).toBeHidden();

    // The item that was filed left the list; the long one is still there.
    await expect(page.getByRole("button", { name: /^Read about tides/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Long note about walls/ })).toBeVisible();
  });

  for (const theme of ["LIGHT", "DARK"] as const) {
    test(`a long site name fits a narrow screen (${theme.toLowerCase()})`, async ({
      authedPage: page,
      authedRequest,
    }) => {
      const site = `${"very-long-made-up-name-".repeat(2)}site.example.com`;
      const content = `https://${site}/a`;
      expect((await authedRequest.post("/api/inbox", { data: { content } })).ok()).toBe(true);
      await addNote(authedRequest, { kind: "RESOURCE", title: "Long name", url: content });
      expect((await authedRequest.patch("/api/me", { data: { theme } })).ok()).toBe(true);
      try {
        await page.setViewportSize({ width: 320, height: 640 });
        const sideways = () =>
          page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
        await page.goto("/library");
        await expect(page.getByText(site, { exact: true })).toBeVisible();
        expect(await sideways()).toBeLessThanOrEqual(0);
        await expectNoA11yViolations(page);

        await page.goto("/inbox");
        await page.getByRole("button", { name: /^https:/ }).click();
        const open = page.getByRole("dialog").getByRole("link", { name: /Open link/ });
        await expect(open).toBeVisible();
        const box = (await open.boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(320);
        await expectNoA11yViolations(page);
      } finally {
        await authedRequest.patch("/api/me", { data: { theme: "SYSTEM" } });
      }
    });
  }
});

test("a decision comes back for review and keeps what happened", async ({
  authedPage: page,
  authedRequest,
  isMobile,
}) => {
  test.skip(isMobile, "sets its own narrow width");
  const title = "Rent for one more year";
  const id = await addNote(authedRequest, {
    kind: "DECISION",
    title,
    expected: "Rent stays as it is",
  });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  // Changing the date looks for the reminder at once.
  const dated = await authedRequest.patch(`/api/notes/${id}`, { data: { reviewOn: today } });
  expect(dated.ok()).toBe(true);

  await page.goto("/board");
  const reminder = page
    .getByRole("list", { name: "Alerts" })
    .getByRole("link", { name: `Time to look back: ${title}` });
  await expect(reminder).toHaveAttribute("href", `/library?item=${id}`);

  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(`/library?item=${id}`);
  const sheet = page.getByRole("dialog", { name: title });
  await expect(sheet.getByText("Review due")).toBeVisible();
  const review = sheet.getByRole("button", { name: "Review it" });
  await review.click();

  const dialog = page.getByRole("dialog", { name: "Review this decision" });
  await expect(dialog.getByText("Rent stays as it is")).toBeVisible();
  await dialog.getByRole("button", { name: "Save review" }).click();
  await expect(dialog.getByText("Say what happened.")).toBeVisible();
  await expect(dialog.getByText("Choose Yes, No or Partly.")).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "What happened?" })).toBeFocused();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expectNoA11yViolations(page);
  }

  await dialog.getByRole("textbox", { name: "What happened?" }).fill("The rent went up a little.");
  await dialog
    .getByRole("group", { name: "Would you decide the same again?" })
    .getByText("Partly", { exact: true })
    .click();
  await dialog.getByRole("button", { name: "Save review" }).click();

  await expect(dialog).toBeHidden();
  await expect(review).toBeFocused();
  await expect(sheet.getByText("Review due")).toHaveCount(0);
  const past = sheet.getByRole("region", { name: "Past reviews" });
  await expect(past.getByText("The rent went up a little.")).toBeVisible();
  await expect(past.getByRole("heading", { name: /Same again: Partly$/ })).toBeVisible();
  await expectNoA11yViolations(page);
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sideways).toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/board");
  await expect(page.getByRole("heading", { name: /needs (your )?attention/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Time to look back/ })).toHaveCount(0);
});

test("a phone opens a saved link from the Inbox @mobile", async ({
  authedPage: page,
  authedRequest,
  isMobile,
}) => {
  test.skip(!isMobile, "phone layout");
  const content = "Tide tables\nhttps://example.com/tides";
  expect((await authedRequest.post("/api/inbox", { data: { content } })).ok()).toBe(true);
  await page.goto("/inbox");
  await page.getByRole("button", { name: /^Tide tables/ }).click();
  const sheet = page.getByRole("dialog", { name: "Captured today" });
  await expect(sheet.getByRole("link", { name: /Open link.*example\.com/ })).toBeVisible();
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
