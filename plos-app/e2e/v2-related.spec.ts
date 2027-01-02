/**
 * Related items (PRD FR-LNK-01..03): a note linked to a project shows on both panels,
 * and a removed link can be brought back.
 */
import type { APIRequestContext } from "@playwright/test";
import { expect, test } from "./fixtures";
import { expectNoA11yViolations } from "./support/a11y";

async function add(request: APIRequestContext, path: string, title: string): Promise<string> {
  const res = await request.post(path, { data: { title } });
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { data: { id: string } }).data.id;
}

test.describe("Related items", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("links a note to a project and shows each on the other", async ({
    authedPage: page,
    authedRequest,
  }) => {
    const note = await add(authedRequest, "/api/notes", "Tile choices");
    const project = await add(authedRequest, "/api/projects", "Kitchen renovation");

    await page.goto(`/library?item=${note}`);
    const panel = page.getByRole("region", { name: "Related" });
    await expect(panel.getByText("Nothing yet.")).toBeVisible();

    const opener = panel.getByRole("button", { name: "Link something" });
    await opener.click();
    const picker = page.getByRole("dialog", { name: "Link something" });
    const search = picker.getByRole("combobox", { name: "Search for something to link" });
    await expect(search).toBeFocused();
    await search.fill("kitchen");
    await expect(picker.getByRole("option", { name: /Kitchen renovation/ })).toBeVisible();
    await expectNoA11yViolations(page);
    await page.keyboard.press("Enter");
    await expect(picker).toBeHidden();
    await expect(opener).toBeFocused();
    await expect(panel.getByRole("link", { name: /Kitchen renovation/ })).toBeVisible();
    await expectNoA11yViolations(page);

    // What is linked already, and the item itself, aren't offered again.
    await opener.click();
    await search.fill("kitchen");
    await expect(picker.getByText("Nothing to link matches that.")).toBeVisible();
    await search.fill("tile");
    await expect(picker.getByText("Nothing to link matches that.")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
    // Escape closed the picker only, not the item behind it.
    await expect(page).toHaveURL(new RegExp(`item=${note}`));

    await panel.getByRole("link", { name: /Kitchen renovation/ }).click();
    await expect(page).toHaveURL(new RegExp(`/projects/${project}$`));
    const back = panel.getByRole("link", { name: /Tile choices/ });
    await expect(back).toBeVisible();
    await expectNoA11yViolations(page);

    await panel.getByRole("button", { name: "Remove link to 'Tile choices'" }).click();
    await expect(back).toBeHidden();
    await expect(panel.getByRole("button", { name: "Link something" })).toBeFocused();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(back).toBeVisible();

    await page.setViewportSize({ width: 320, height: 640 });
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(sideways).toBeLessThanOrEqual(0);
  });
});
