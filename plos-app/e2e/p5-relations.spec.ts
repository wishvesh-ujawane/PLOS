/**
 * Phase 5 — Relations (IMPLEMENTATION-PLAN 5.5, DESIGN §14.8): add a person,
 * add a key date for them and log a contact.
 */
import AxeBuilder from "@axe-core/playwright";
import { addDays, todayIst } from "../src/lib/dates";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

test.describe("Relations", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("add a person, a key date and log a contact", async ({ authedPage: page }) => {
    await page.goto("/relations");
    await expect(page.getByRole("heading", { level: 1, name: "Relations" })).toBeVisible();
    await expect(page.getByText("No people yet.")).toBeVisible();

    await page.getByRole("button", { name: "Person", exact: true }).click();
    const personDialog = page.getByRole("dialog", { name: "Add person" });
    await personDialog.getByLabel("Name").fill("Asha");
    await personDialog.getByLabel("Relationship").fill("Sister");
    await personDialog.getByLabel("Be in touch every (days)").fill("7");
    await personDialog.getByRole("button", { name: "Add person" }).click();
    await expect(personDialog).toBeHidden();

    const people = page.getByRole("list", { name: "People" });
    await expect(people.getByText("Asha")).toBeVisible();
    await expect(people.getByText("No contact logged")).toBeVisible();

    await people.getByRole("link", { name: /Asha/ }).click();
    // She opens beside the list (DESIGN §8.30); her own page still works.
    await expect(page).toHaveURL(/\/relations\?item=[^/]+$/);
    await expect(page.getByRole("heading", { level: 2, name: "Asha" })).toBeFocused();
    const id = new URL(page.url()).searchParams.get("item");
    await page.goto(`/relations/${id}`);
    await expect(page.getByRole("heading", { level: 1, name: "Asha" })).toBeVisible();

    const soon = addDays(todayIst(), 5);
    await page.getByRole("button", { name: "Add key date" }).click();
    const dateDialog = page.getByRole("dialog", { name: "Add key date" });
    await dateDialog.getByLabel("Title").fill("Asha's birthday");
    await dateDialog.getByLabel("Date").fill(`1995-${soon.slice(5)}`);
    await expect(dateDialog.getByLabel("Person")).toHaveValue(/.+/);
    await dateDialog.getByRole("button", { name: "Add key date" }).click();
    await expect(dateDialog).toBeHidden();
    await expect(
      page.getByRole("list", { name: "Key dates" }).getByText("Asha's birthday"),
    ).toBeVisible();

    await page.getByRole("button", { name: "Log contact" }).click();
    const contactDialog = page.getByRole("dialog", { name: "Log contact with Asha" });
    await contactDialog.getByLabel("Note").fill("Called about the trip");
    await contactDialog.getByRole("button", { name: "Log contact" }).click();
    await expect(contactDialog).toBeHidden();
    await expect(
      page.getByRole("list", { name: "Contact history" }).getByText("Called about the trip"),
    ).toBeVisible();
    await expect(page.getByText("Last contact today")).toBeVisible();

    await page.getByRole("link", { name: "Relations", exact: true }).first().click();
    await expect(
      page.getByRole("list", { name: "Upcoming key dates" }).getByText("Asha's birthday"),
    ).toBeVisible();
    await expect(
      page.getByRole("list", { name: "People" }).getByText("Last contact today"),
    ).toBeVisible();

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`)).toEqual([]);
  });
});
