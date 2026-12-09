/**
 * 11.1 Weekly review (PRD J7, FR-REV-01..04, DESIGN §14.10): the full-screen
 * stepper rates a pillar, picks next week's focus and finalises; the score
 * reaches the pillar and the review joins the history.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { settle } from "./support/settle";

test.describe("J7 Weekly review", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("rates a pillar, picks a focus and finalises", async ({ authedPage: page }) => {
    await page.goto("/reviews");
    await expect(page.getByRole("heading", { level: 1, name: "Reviews" })).toBeVisible();
    await expect(page.getByText("No reviews yet.")).toBeVisible();
    await page.getByRole("button", { name: "Start review" }).click();
    await expect(page).toHaveURL(/\/reviews\/[^/]+$/);
    await expect(page.getByRole("heading", { level: 1, name: "Weekly review" })).toBeVisible();
    await expect(page.getByText(/^Step 1 of \d+ · Overview/)).toBeVisible();
    await expect(page.getByText("Tasks done")).toBeVisible();

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      results.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
    ).toEqual([]);
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page.getByText(/^Step 2 of \d+ · Health/)).toBeVisible();
    await page
      .getByRole("group", { name: "Health score" })
      .getByRole("radio", { name: "7 out of 10" })
      .check({ force: true });
    await page.getByLabel("Next").fill("Walk after dinner");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText(/^Step 3 of \d+ · /)).toBeVisible();

    // The other seven pillars are skipped.
    for (let i = 0; i < 7; i += 1) {
      await page.getByRole("button", { name: "Skip this pillar" }).click();
    }
    await expect(page.getByText(/· Next week's focus$/)).toBeVisible();
    await page.getByLabel("Health", { exact: true }).check();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText(/· Proposed tasks$/)).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();

    const summary = page.getByRole("region", { name: "Summary" });
    await expect(summary.getByText("7/10")).toBeVisible();
    await page.getByRole("button", { name: "Finish review" }).click();
    await expect(page).toHaveURL(/\/reviews$/);
    await expect(page.getByText("Done. You finalised this week's review.")).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Past reviews" }).getByRole("listitem"),
    ).toHaveCount(1);

    const pillar = await page.request.get("/api/pillars/HEALTH");
    const body = (await pillar.json()) as { data: { pillar: { score: number; nextText: string } } };
    expect(body.data.pillar).toMatchObject({ score: 7, nextText: "Walk after dinner" });
  });
});
