/**
 * Files (PRD FR-ATT-01..04, B-02): photos and PDFs added while capturing and to saved
 * items. Storage is the fake in `support/fake-storage.ts`; `page.route` makes the
 * browser's own upload fail or wait.
 */
import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { makePdf } from "../tests/support/pdf";
import { expect, test } from "./fixtures";
import { STORAGE_URL } from "./helpers/paths";
import { expectNoA11yViolations } from "./support/a11y";
import { startFakeStorage } from "./support/fake-storage";

const UPLOADS = `${STORAGE_URL}/storage/v1/object/upload/sign/**`;
const PDF = Buffer.from("%PDF-1.4\n% made up\n%%EOF\n");
const pdf = (name: string) => ({ name, mimeType: "application/pdf", buffer: PDF });
const PLACE = "GPS made-up place";

let storage: Awaited<ReturnType<typeof startFakeStorage>>;

test.beforeAll(async () => {
  storage = await startFakeStorage();
});
test.afterAll(async () => {
  await storage.close();
});
test.beforeEach(() => storage.objects.clear());

/** A JPEG of noise, so it is large, with an EXIF block: turned a quarter, and a place. */
async function phonePhoto(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 4032;
    canvas.height = 3024;
    const context = canvas.getContext("2d")!;
    const pixels = context.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      pixels.data[i] = Math.random() * 255;
      pixels.data[i + 1] = Math.random() * 255;
      pixels.data[i + 2] = Math.random() * 255;
      pixels.data[i + 3] = 255;
    }
    context.putImageData(pixels, 0, 0);
    return canvas.toDataURL("image/jpeg", 0.95).split(",")[1]!;
  });
  const jpeg = Buffer.from(base64, "base64");
  // Big-endian TIFF with one entry, Orientation = 6, then the made-up place.
  const exif = Buffer.concat([
    Buffer.from(
      "Exif\0\0MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0\x06\0\0\0\0\0\0",
      "latin1",
    ),
    Buffer.from(PLACE),
  ]);
  const header = Buffer.from([0xff, 0xe1, 0, 0]);
  header.writeUInt16BE(exif.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), header, exif, jpeg.subarray(2)]);
}

/** Width and height from a JPEG's start-of-frame segment. */
function jpegSize(bytes: Buffer) {
  for (let at = 2; at < bytes.length; at += 2 + bytes.readUInt16BE(at + 2)) {
    if (bytes[at + 1]! >= 0xc0 && bytes[at + 1]! <= 0xc2) {
      return { width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) };
    }
  }
  throw new Error("Not a JPEG");
}

async function choose(page: Page, area: Locator, files: Parameters<Locator["setInputFiles"]>[0]) {
  const chooser = page.waitForEvent("filechooser");
  // By keyboard: the button must work without a pointer.
  await area.getByRole("button", { name: "Add file" }).press("Enter");
  await (await chooser).setFiles(files);
}

async function inboxItems(request: APIRequestContext) {
  const res = await request.get("/api/inbox");
  return ((await res.json()) as { data: { content: string; attachmentCount: number }[] }).data;
}

async function create(request: APIRequestContext, url: string, data: Record<string, unknown>) {
  const res = await request.post(url, { data });
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { data: { id: string } }).data.id;
}

/** A file already on an item, added through the API as the app does it. */
async function attach(
  request: APIRequestContext,
  parent: { inboxItemId: string } | { noteId: string },
  name: string,
) {
  const res = await request.post("/api/uploads/sign", {
    data: { kind: "ATTACHMENT", contentType: "application/pdf", sizeBytes: PDF.length },
  });
  const { uploadUrl, path } = ((await res.json()) as { data: { uploadUrl: string; path: string } })
    .data;
  await request.fetch(uploadUrl, {
    method: "PUT",
    headers: { "content-type": "application/pdf" },
    data: PDF,
  });
  await create(request, "/api/attachments", { path, name, ...parent });
}

const filesIn = (area: Locator) => area.getByRole("list", { name: "Files" });

test.describe("Files", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("a large photo and a PDF are captured without text", async ({
    authedPage: page,
    authedRequest,
  }) => {
    // Twelve million pixels are made, sent to the page and made smaller there.
    test.slow();
    await page.goto("/inbox");
    const photo = await phonePhoto(page);
    expect(photo.length).toBeGreaterThan(5 * 1024 * 1024);

    await page.getByRole("banner").getByRole("button", { name: "Capture" }).click();
    const popover = page.getByRole("dialog", { name: "Capture" });
    await choose(page, popover, [
      { name: "holiday.JPEG", mimeType: "image/jpeg", buffer: photo },
      pdf("lease.pdf"),
    ]);
    await expect(filesIn(popover).getByText("Uploads when you save")).toHaveCount(2);
    await expectNoA11yViolations(page);
    await popover.getByRole("button", { name: "Capture", exact: true }).click();
    await expect(page.getByText("Captured to Inbox")).toBeVisible();
    await expect(popover).toBeHidden();

    expect(await inboxItems(authedRequest)).toMatchObject([
      { content: "holiday.jpg, lease.pdf", attachmentCount: 2 },
    ]);
    const stored = [...storage.objects.values()].find((o) => o.type === "image/jpeg")!;
    // Turned upright as its EXIF said, made smaller, and without the place or any EXIF.
    expect(jpegSize(stored.bytes)).toEqual({ width: 1800, height: 2400 });
    expect(stored.bytes.includes(PLACE)).toBe(false);
    expect(stored.bytes.includes("Exif")).toBe(false);

    const row = page.getByRole("list", { name: "New items" }).getByRole("button");
    await expect(row.filter({ hasText: "2 files" })).toBeVisible();
    await row.filter({ hasText: "holiday.jpg" }).click();
    const item = page.getByRole("region", { name: "Captured today" });
    await expect(item.getByRole("button", { name: "To task" })).toBeDisabled();
    await expect(item.getByRole("button", { name: "To project idea" })).toBeDisabled();
    await expect(
      item.getByText("This item has files. Move it to the Library to keep them."),
    ).toBeVisible();

    const link = filesIn(item).getByRole("link", { name: /lease\.pdf.*opens in a new tab/ });
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await filesIn(item).getByRole("button", { name: "View 'holiday.jpg'" }).click();
    const viewer = page.getByRole("dialog", { name: "holiday.jpg" });
    await expect(viewer.getByRole("img", { name: "holiday.jpg" })).toBeVisible();
    await expectNoA11yViolations(page);
    await page.keyboard.press("Escape");
    await expect(filesIn(item).getByRole("button", { name: "View 'holiday.jpg'" })).toBeFocused();

    await item.getByRole("button", { name: "To Library" }).click();
    const filing = page.getByRole("dialog", { name: "New Library item" });
    await filing.getByRole("button", { name: "Add to Library" }).click();
    await expect(filing).toBeHidden();
    await page.goto("/library");
    await expect(page.getByRole("button", { name: /^holiday\.jpg.*2 files/ })).toBeVisible();
  });

  test("a failed upload keeps the saved item and can be tried again", async ({
    authedPage: page,
    authedRequest,
  }) => {
    let fail = true;
    await page.route(UPLOADS, (route) => {
      if (route.request().method() === "PUT" && fail) {
        fail = false;
        return route.abort();
      }
      return route.continue();
    });
    await page.goto("/board");
    const box = page.getByLabel("Capture to Inbox");
    const card = page.locator("form").filter({ has: box });
    await box.fill("Lease to sign");
    await choose(page, card, [pdf("lease.pdf")]);
    await page.getByRole("button", { name: "Save", exact: true }).click();

    await expect(card.getByText("Saved to the Inbox, but a file wasn't uploaded.")).toBeVisible();
    await expect(filesIn(card).getByText(/^Not uploaded\./)).toBeVisible();
    await expect(box).toHaveValue("");
    expect(await inboxItems(authedRequest)).toMatchObject([
      { content: "Lease to sign", attachmentCount: 0 },
    ]);
    await expectNoA11yViolations(page);

    await filesIn(card).getByRole("button", { name: "Try again: lease.pdf" }).press("Enter");
    await expect(page.getByText("Captured to Inbox")).toBeVisible();
    await expect(filesIn(card)).toHaveCount(0);
    // Neither the item nor the file twice.
    expect(await inboxItems(authedRequest)).toMatchObject([
      { content: "Lease to sign", attachmentCount: 1 },
    ]);
    expect(storage.objects.size).toBe(1);
  });

  test("a wrong type or size is refused before anything is uploaded", async ({
    authedPage: page,
  }) => {
    let signed = 0;
    page.on("request", (r) => {
      if (r.url().endsWith("/api/uploads/sign")) signed += 1;
    });
    await page.goto("/board");
    const box = page.getByLabel("Capture to Inbox");
    const card = page.locator("form").filter({ has: box });
    await choose(page, card, [
      { name: "a.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") },
      { name: "b.heic", mimeType: "image/heic", buffer: Buffer.from("made up") },
      { name: "c.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(10 * 1024 * 1024 + 1) },
      { name: "d.png", mimeType: "image/png", buffer: Buffer.from("not a picture") },
    ]);
    for (const reason of [
      "a.gif: Use a JPEG, PNG or WebP picture, or a PDF.",
      "b.heic: Use JPEG, PNG or WebP.",
      "c.pdf: Use a PDF of 10 MB or less.",
      "d.png: This picture can't be opened here. Use JPEG, PNG or WebP.",
    ]) {
      await expect(card.getByText(reason)).toBeVisible();
    }
    await expect(filesIn(card)).toHaveCount(0);
    expect(signed).toBe(0);
  });

  test("a screenshot is pasted, a file is dropped, and pasted text stays text", async ({
    authedPage: page,
  }) => {
    await page.goto("/board");
    const box = page.getByLabel("Capture to Inbox");
    const card = page.locator("form").filter({ has: box });
    await box.evaluate(async (field) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 40;
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
      const files = new DataTransfer();
      files.items.add(new File([blob!], "image.png", { type: "image/png" }));
      field.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: files, bubbles: true, cancelable: true }),
      );
      const dropped = new DataTransfer();
      dropped.items.add(new File(["%PDF-1.4"], "plan.pdf", { type: "application/pdf" }));
      for (const type of ["dragover", "drop"]) {
        field.dispatchEvent(
          new DragEvent(type, { dataTransfer: dropped, bubbles: true, cancelable: true }),
        );
      }
    });
    await expect(filesIn(card).getByText(/^image\.(jpg|png)$/)).toBeVisible();
    await expect(filesIn(card).getByText("plan.pdf")).toBeVisible();

    // Text that comes with a picture (as from a document) is pasted as text, no file added.
    const leftToTheBrowser = await box.evaluate((field) => {
      const mixed = new DataTransfer();
      mixed.setData("text/plain", "words");
      mixed.items.add(new File(["x"], "other.png", { type: "image/png" }));
      return field.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: mixed, bubbles: true, cancelable: true }),
      );
    });
    expect(leftToTheBrowser).toBe(true);
    await expect(filesIn(card).getByRole("listitem")).toHaveCount(2);

    // Removing keeps the focus in the list, then on "Add file".
    await filesIn(card)
      .getByRole("button", { name: /^Remove 'image/ })
      .press("Enter");
    await expect(filesIn(card).getByRole("button", { name: "Remove 'plan.pdf'" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(card.getByRole("button", { name: "Add file" })).toBeFocused();
  });

  test("leaving during an upload asks, and a file is removed after asking", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const id = await create(authedRequest, "/api/inbox", { content: "Lease to sign" });
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(UPLOADS, async (route) => {
      if (route.request().method() === "PUT") await held;
      await route.continue();
    });
    await page.goto(`/inbox?item=${id}`);
    const item = page.getByRole("region", { name: "Captured today" });
    await choose(page, item, [pdf("lease.pdf")]);
    await expect(item.getByRole("progressbar", { name: "Uploading lease.pdf" })).toBeVisible();
    await expect(item.getByRole("button", { name: "To task" })).toBeDisabled();

    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Habits" })
      .click();
    const ask = page.getByRole("alertdialog", { name: "Discard changes?" });
    await ask.getByRole("button", { name: "Keep editing" }).click();
    await expect(page).toHaveURL(/\/inbox/);

    release();
    const remove = filesIn(item).getByRole("button", { name: "Remove 'lease.pdf'" });
    await expect(filesIn(item).getByRole("link", { name: /lease\.pdf/ })).toBeVisible();
    await remove.click();
    await page
      .getByRole("alertdialog", { name: "Remove 'lease.pdf'?" })
      .getByRole("button", { name: "Remove" })
      .click();
    await expect(page.getByText("Removed 'lease.pdf'")).toBeVisible();
    await expect(filesIn(item)).toHaveCount(0);
    await expect(item.getByRole("button", { name: "Add file" })).toBeFocused();
    await expect(item.getByRole("button", { name: "To task" })).toBeEnabled();
    expect(storage.objects.size).toBe(0);
  });

  test("the Inbox's own box takes a file and stays while items open beside it", async ({
    authedPage: page,
    authedRequest,
  }) => {
    await create(authedRequest, "/api/inbox", { content: "Read about tides" });
    await page.goto("/inbox");
    const field = page.getByLabel("Capture a thought");
    const card = page.locator("form").filter({ has: field });
    await field.fill("Lease to sign");
    await choose(page, card, [pdf("lease.pdf")]);

    // Opening and closing an item loses nothing, so it doesn't ask.
    await page.getByRole("button", { name: /^Read about tides/ }).click();
    const item = page.getByRole("region", { name: "Captured today" });
    await item.getByRole("button", { name: "Close details" }).click();
    await expect(page.getByText("No item selected.")).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(filesIn(card).getByText("lease.pdf")).toBeVisible();

    // Leaving the page does.
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Habits" })
      .click();
    await page
      .getByRole("alertdialog", { name: "Discard changes?" })
      .getByRole("button", { name: "Keep editing" })
      .click();

    await field.press("Enter");
    await expect(page.getByText("Captured to Inbox")).toBeVisible();
    await expect(field).toHaveValue("");
    await expect(filesIn(card)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Lease to sign.*1 file/ })).toBeVisible();
  });

  test("turning the screen keeps the open capture box with its text and file", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const box = page.getByRole("dialog", { name: "Capture" });
    const turn = async (from: [number, number], to: [number, number], words: string) => {
      await page.setViewportSize({ width: from[0], height: from[1] });
      await page.goto("/inbox");
      // The tab bar's button under 700 px, else the top bar's.
      const bar =
        from[0] < 700
          ? page.getByRole("navigation", { name: "Main navigation" })
          : page.getByRole("banner");
      await bar.getByRole("button", { name: "Capture" }).click();
      await box.getByRole("textbox").fill(words);
      await choose(page, box, [pdf("lease.pdf")]);
      await page.setViewportSize({ width: to[0], height: to[1] });
      await expect(box.getByRole("textbox")).toHaveValue(words);
      await expect(filesIn(box).getByText("lease.pdf")).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(1);
      await box.getByRole("button", { name: "Capture", exact: true }).click();
      await expect(box).toBeHidden();
    };
    // A phone turned on its side, and back again.
    await turn([390, 844], [844, 390], "Typed in the sheet");
    await turn([844, 390], [390, 844], "Typed in the popover");
    expect(await inboxItems(authedRequest)).toMatchObject([
      { content: "Typed in the popover", attachmentCount: 1 },
      { content: "Typed in the sheet", attachmentCount: 1 },
    ]);
  });

  test("switching lists waits for the answer, and a failed file says why actions wait", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const id = await create(authedRequest, "/api/inbox", { content: "Lease to sign" });
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(UPLOADS, async (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      await held;
      return route.abort();
    });
    await page.goto(`/inbox?item=${id}`);
    const item = page.getByRole("region", { name: "Captured today" });
    await choose(page, item, [pdf("lease.pdf")]);
    await expect(item.getByRole("progressbar")).toHaveCount(1);

    const ask = page.getByRole("alertdialog", { name: "Discard changes?" });
    await page.getByRole("radio", { name: "Parked" }).click({ force: true });
    await ask.getByRole("button", { name: "Keep editing" }).click();
    await expect(page.getByRole("radio", { name: "New" })).toBeChecked();
    await expect(item.getByRole("progressbar")).toHaveCount(1);

    release();
    const why = "Try the file again or remove it first.";
    await expect(item.getByText(why)).toBeVisible();
    for (const name of ["To task", "To Library", "Park", "Delete item"]) {
      const button = item.getByRole("button", { name, exact: true });
      await expect(button).toBeDisabled();
      await expect(button).toHaveAccessibleDescription(why);
    }
    await page.getByRole("radio", { name: "Parked" }).click({ force: true });
    await ask.getByRole("button", { name: "Discard" }).click();
    await expect(page.getByText("Nothing parked.")).toBeVisible();
  });

  test("discarding an item's upload drops it even when the capture box holds the page", async ({
    authedPage: page,
    authedRequest,
  }) => {
    await create(authedRequest, "/api/inbox", { content: "Read about tides" });
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(UPLOADS, async (route) => {
      if (route.request().method() === "PUT") await held;
      // The discarded upload is gone by the time it is let through.
      await route.continue().catch(() => undefined);
    });
    await page.goto("/inbox");
    const card = page.locator("form").filter({ has: page.getByLabel("Capture a thought") });
    await choose(page, card, [pdf("box.pdf")]);
    await page.getByRole("button", { name: /^Read about tides/ }).click();
    const item = page.getByRole("region", { name: "Captured today" });
    await choose(page, item, [pdf("pane.pdf")]);
    await expect(item.getByRole("progressbar")).toHaveCount(1);

    // A link away asks about the item first, then about the box.
    await page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Habits" })
      .click();
    const ask = page.getByRole("alertdialog", { name: "Discard changes?" });
    await ask.getByRole("button", { name: "Discard" }).click();
    await ask.getByRole("button", { name: "Keep editing" }).click();

    await expect(page).toHaveURL(/\/inbox/);
    await expect(item.getByRole("progressbar")).toHaveCount(0);
    await expect(item.getByText("pane.pdf")).toHaveCount(0);
    await expect(item.getByRole("button", { name: "To task" })).toBeEnabled();
    await expect(filesIn(card).getByText("box.pdf")).toBeVisible();
    release();
  });

  test("the Library takes files with a new item and on a saved one", async ({
    authedPage: page,
  }) => {
    await page.goto("/library");
    await page.getByRole("button", { name: "New item" }).first().click();
    const dialog = page.getByRole("dialog", { name: "New Library item" });
    await dialog.getByRole("textbox", { name: "Title" }).fill("Flat papers");
    await choose(page, dialog, [pdf("lease.pdf")]);
    await dialog.getByRole("button", { name: "Add to Library" }).click();
    await expect(dialog).toBeHidden();

    const row = page.getByRole("button", { name: /^Flat papers.*1 file/ });
    await row.click();
    const pane = page.getByRole("region", { name: "Flat papers" });
    await expect(filesIn(pane).getByRole("link", { name: /lease\.pdf/ })).toBeVisible();
    await choose(page, pane, [pdf("receipt.pdf")]);
    await expect(filesIn(pane).getByRole("link", { name: /receipt\.pdf/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Flat papers.*2 files/ })).toBeVisible();
  });

  for (const theme of ["LIGHT", "DARK"] as const) {
    test(`files fit a narrow screen (${theme.toLowerCase()})`, async ({
      authedPage: page,
      authedRequest,
    }) => {
      const noteId = await create(authedRequest, "/api/notes", { title: "Flat papers" });
      await attach(authedRequest, { noteId }, `${"a-very-long-made-up-name-".repeat(6)}.pdf`);
      expect((await authedRequest.patch("/api/me", { data: { theme } })).ok()).toBe(true);
      try {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto(`/library?item=${noteId}`);
        const sheet = page.getByRole("dialog", { name: "Flat papers" });
        await expect(filesIn(sheet).getByRole("link")).toBeVisible();
        const sideways = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(sideways).toBeLessThanOrEqual(0);
        await expectNoA11yViolations(page);
      } finally {
        await authedRequest.patch("/api/me", { data: { theme: "SYSTEM" } });
      }
    });
  }
});

test("a phone adds a file while capturing and finds it on the item @mobile", async ({
  authedPage: page,
  isMobile,
}) => {
  test.skip(!isMobile, "phone layout");
  await page.goto("/inbox");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("button", { name: "Capture" })
    .click();
  const sheet = page.getByRole("dialog", { name: "Capture" });
  await choose(page, sheet, [pdf("lease.pdf")]);
  await expectNoA11yViolations(page);
  await sheet.getByRole("button", { name: "Capture", exact: true }).click();
  await expect(page.getByText("Captured to Inbox")).toBeVisible();

  await page.getByRole("button", { name: /^lease\.pdf.*1 file/ }).click();
  const item = page.getByRole("dialog", { name: "Captured today" });
  await expect(filesIn(item).getByRole("link", { name: /lease\.pdf/ })).toBeVisible();
});

/** B-04: the text of a PDF is shown and found; a picture is read by the (fake) AI on request. */
test("text in files is shown, read on request, corrected and found", async ({
  authedPage: page,
  authedRequest,
  isMobile,
}) => {
  test.skip(isMobile, "desktop layout");
  const noteId = await create(authedRequest, "/api/notes", { title: "Lease papers" });
  const keep = async (name: string, contentType: string, data: Buffer) => {
    const res = await authedRequest.post("/api/uploads/sign", {
      data: { kind: "ATTACHMENT", contentType, sizeBytes: data.length },
    });
    const signed = ((await res.json()) as { data: { uploadUrl: string; path: string } }).data;
    await authedRequest.fetch(signed.uploadUrl, {
      method: "PUT",
      headers: { "content-type": contentType },
      data,
    });
    await create(authedRequest, "/api/attachments", { path: signed.path, name, noteId });
  };
  await keep("lease.pdf", "application/pdf", Buffer.from(makePdf(["The quokka deposit"])));
  const pixel =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  await keep("receipt.png", "image/png", Buffer.from(pixel, "base64"));

  await page.goto(`/library?item=${noteId}`);
  const files = filesIn(page.getByRole("region", { name: "Lease papers" }));
  await files.getByText("Text in this file").click();
  await expect(files.getByRole("group", { name: "Text in lease.pdf" })).toContainText(
    "quokka deposit",
  );
  await expect(files.getByText("Read by a machine, may contain mistakes")).toBeVisible();

  await files.getByRole("button", { name: "Read the text in receipt.png" }).press("Enter");
  await expect(files.getByRole("group", { name: "Text in receipt.png" })).toContainText(
    "Fake text read from the picture.",
  );
  await expectNoA11yViolations(page);

  await files.getByRole("button", { name: "Correct the text in lease.pdf" }).click();
  await files.getByRole("textbox", { name: "Text in this file" }).fill("The numbat deposit");
  await files.getByRole("button", { name: "Save", exact: true }).click();
  await expect(files.getByText("Corrected by you")).toBeVisible();

  const res = await authedRequest.get("/api/search?q=numbat");
  expect(((await res.json()) as { data: { type: string }[] }).data).toMatchObject([
    { type: "file" },
  ]);
});
