/**
 * A-04 (API §3.6): the answer to a capture gets lost after it was saved. Saving the
 * same text again adds nothing; changed text is saved; and after a success the same
 * text can be captured twice on purpose.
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
});
