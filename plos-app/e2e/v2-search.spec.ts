/**
 * V2 Phase 2: the command palette also finds the owner's records (DESIGN §7.4, API §7.6a).
 */
import { expect, test } from "./fixtures";
import { expectNoA11yViolations } from "./support/a11y";

test("search finds a record and opens it @mobile", async ({
  authedPage: page,
  authedRequest,
  isMobile,
}) => {
  const task = await authedRequest.post("/api/tasks", { data: { title: "Renew zebra permit" } });
  expect(task.ok()).toBe(true);
  const item = await authedRequest.post("/api/inbox", { data: { content: "Zebra crossing idea" } });
  expect(item.ok()).toBe(true);

  await page.goto("/tasks");
  // The phone's app bar has a search button; wider screens also take the shortcut.
  if (isMobile) await page.getByRole("button", { name: /search/i }).click();
  else {
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.keyboard.press("Control+k");
  }
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await palette.getByRole("combobox").fill("zebra");

  await expect(palette.getByRole("option", { name: /Zebra crossing idea.*Inbox/ })).toBeVisible();
  await expectNoA11yViolations(page);

  await palette.getByRole("option", { name: /Renew zebra permit.*Task/ }).click();
  await expect(page).toHaveURL(/\/tasks\?item=/);
  await expect(palette).toBeHidden();
});
