/**
 * 11.2-11.3 Businesses (PRD FR-BIZ-01..05, DESIGN §14.6): add a business and a
 * KPI, enter this week's number, and accept a step from the business coach.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

test.describe("Businesses", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("adds a business and a KPI, logs the week and accepts a coach step", async ({
    authedPage: page,
  }) => {
    await page.goto("/businesses");
    await expect(page.getByText("No businesses yet.")).toBeVisible();
    await page.getByRole("button", { name: "Add business" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Test Bakery");
    await dialog.getByRole("button", { name: "Add business" }).click();
    await expect(dialog).toBeHidden();
    // A new business opens straight away.
    await expect(page).toHaveURL(/\/businesses\/[^/]+$/);
    await expect(page.getByRole("heading", { level: 1, name: "Test Bakery" })).toBeVisible();

    await page.getByRole("button", { name: "Add KPI" }).click();
    const kpi = page.getByRole("dialog", { name: "Add a KPI" });
    await kpi.getByLabel("Name").fill("Paying users");
    await kpi.getByLabel("Unit").fill("users");
    await kpi.getByLabel("Weekly target").fill("10");
    await kpi.getByRole("button", { name: "Add KPI" }).click();
    await expect(kpi).toBeHidden();

    await page.getByLabel("Paying users (users)").fill("3");
    await page.getByRole("button", { name: "Save this week" }).click();
    await expect(page.getByLabel("Paying users (users)")).toHaveValue("3");

    await page.getByRole("button", { name: "Suggest next steps" }).click();
    const step = page.getByRole("article").filter({ hasText: "Work on:" }).first();
    await expect(step).toBeVisible();
    const title = (await step.getByRole("heading").first().textContent())?.trim() ?? "";
    expect(title).toMatch(/^Work on: /);
    await step.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByText(`Added task: ${title}`)).toBeVisible();

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
    ).toEqual([]);
  });
});
