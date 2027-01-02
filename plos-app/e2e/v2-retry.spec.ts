/**
 * A-04 (API §3.6): the answer to a capture gets lost after it was saved. Saving the
 * same text again adds nothing; changed text is saved; and after a success the same
 * text can be captured twice on purpose. Also slow answers: nothing typed while one is
 * on its way is lost.
 */
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { prismaTest } from "./helpers/db";

/** The server gets the next capture and saves it, but the browser never hears back. */
async function loseNextAnswer(page: Page) {
  await page.route(
    "**/api/inbox",
    async (route) => {
      await route.fetch();
      await route.abort("connectionreset");
    },
    { times: 1 },
  );
}

test.describe("Trying again after a lost answer", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("the Board's capture box saves once, and saves changed text", async ({
    authedPage: page,
    e2eUserId: userId,
  }) => {
    const saved = (content: string) => prismaTest().inboxItem.count({ where: { userId, content } });
    await page.goto("/board");
    const box = page.getByLabel("Capture to Inbox");
    const save = page.getByRole("button", { name: "Save", exact: true });
    const failed = page.getByText("You're offline or PLOS can't be reached.", { exact: false });
    const answered = () =>
      page.waitForResponse(
        (r) => r.url().endsWith("/api/inbox") && r.request().method() === "POST",
      );

    // Saved, answer lost, pressed again without changes: one item.
    await loseNextAnswer(page);
    await box.fill("Buy milk");
    await save.click();
    await expect(failed).toBeVisible();
    await expect(box).toHaveValue("Buy milk");
    const replay = answered();
    await save.click();
    expect((await replay).status()).toBe(201);
    await expect(box).toHaveValue("");
    expect(await saved("Buy milk")).toBe(1);

    // The same words after a success are a new capture.
    const second = answered();
    await box.fill("Buy milk");
    await save.click();
    expect((await second).status()).toBe(201);
    await expect(box).toHaveValue("");
    expect(await saved("Buy milk")).toBe(2);

    // Answer lost, text changed: the new text is saved, not refused.
    await loseNextAnswer(page);
    await box.fill("Call the plumber");
    await save.click();
    await expect(failed).toBeVisible();
    const changed = answered();
    await box.fill("Call the plumber on Monday");
    await save.click();
    expect((await changed).status()).toBe(201);
    await expect(box).toHaveValue("");
    expect(await saved("Call the plumber on Monday")).toBe(1);
  });

  test("what is typed while a capture is saving stays, and closing asks", async ({
    authedPage: page,
  }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/inbox", async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    });
    await page.goto("/habits");
    await page.getByRole("banner").getByRole("button", { name: "Capture" }).click();
    const popover = page.getByRole("dialog", { name: "Capture" });
    const box = popover.getByRole("textbox");
    await box.fill("First thought");
    await popover.getByRole("button", { name: "Capture", exact: true }).click();
    await box.fill("First thought and more");
    release();
    await expect(page.getByText("Captured to Inbox")).toBeVisible();
    await expect(box).toHaveValue("First thought and more");

    const ask = page.getByRole("alertdialog", { name: "Discard changes?" });
    await box.press("Escape");
    await ask.getByRole("button", { name: "Keep editing" }).click();
    await expect(box).toHaveValue("First thought and more");
    await box.press("Escape");
    await ask.getByRole("button", { name: "Discard" }).click();
    await expect(popover).toBeHidden();
  });

  test("a memory that is being saved stays open until the answer", async ({ authedPage: page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/api/memories", async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    });
    await page.goto("/settings/memory");
    await page.getByRole("button", { name: "Add a memory" }).click();
    const dialog = page.getByRole("dialog", { name: "Add a memory" });
    await dialog.getByLabel("What should PLOS remember?").fill("Prefers morning walks");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    release();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Prefers morning walks")).toBeVisible();
  });
});
