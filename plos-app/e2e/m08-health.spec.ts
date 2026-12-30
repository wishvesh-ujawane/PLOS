/**
 * M8 — Health (IMPLEMENTATION-PLAN 11.4, PRD J4 evening check-in, DESIGN §14.7):
 * the check-in saves in one go and shows as a summary, trends pick it up, a
 * medicine's dose is ticked and a checkup is marked done.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { todayIst } from "../src/lib/dates";
import { settle } from "./support/settle";

test.describe("M8 — Health", () => {
  test("evening check-in, trends, a dose and a checkup (J4)", async ({
    authedPage: page,
    isMobile,
  }) => {
    test.skip(isMobile, "desktop layout; the phone has its own test");
    await page.goto("/health");
    await expect(page.getByRole("heading", { level: 1, name: "Health" })).toBeVisible();
    await expect(page.getByText("General wellness guidance, not medical advice.")).toBeVisible();

    const checkIn = page.getByRole("region", { name: "Today's check-in" });
    // Sleep is asked in "Plan your day" (U-06); it is logged here through the same request.
    await expect(checkIn.getByRole("spinbutton", { name: /Sleep/ })).toHaveCount(0);
    await page.request.put(`/api/health/check-in/${todayIst()}`, {
      headers: { origin: new URL(page.url()).origin },
      data: { sleepHours: 7.5 },
    });
    await checkIn.getByLabel("Steps").fill("8000");
    await checkIn.getByLabel("Workout", { exact: true }).fill("30");
    await checkIn.getByLabel("Workout type").fill("Run");
    await checkIn
      .getByRole("group", { name: "Mood" })
      .getByRole("radio", { name: "4 Good" })
      .check({ force: true });
    await checkIn
      .getByRole("group", { name: "Energy" })
      .getByRole("radio", { name: "3 OK" })
      .check({ force: true });
    await checkIn.getByRole("button", { name: "Save check-in" }).click();

    const summary = checkIn.getByRole("list", { name: "Today's check-in" });
    await expect(summary.getByText("Sleep 7.5 hrs")).toBeVisible();
    await expect(summary.getByText("Workout 30 min (Run)")).toBeVisible();
    await expect(summary.getByText("Mood 4/5")).toBeVisible();

    await page.reload();
    await expect(summary.getByText("8,000 steps")).toBeVisible();
    await checkIn.getByRole("button", { name: "Edit" }).click();
    await checkIn.getByLabel("Steps").fill("9500");
    await checkIn.getByRole("button", { name: "Save check-in" }).click();
    await expect(summary.getByText("9,500 steps")).toBeVisible();

    const trends = page.getByRole("region", { name: "Trends" });
    await expect(trends.getByText("7.5 hrs")).toBeVisible();
    await trends.getByRole("tab", { name: "Workout" }).click();
    await expect(trends.getByText("1 day", { exact: true })).toBeVisible();

    const medicines = page.getByRole("region", { name: "Medicines" });
    await medicines.getByRole("button", { name: "Add" }).click();
    const medDialog = page.getByRole("dialog", { name: "Add a medicine" });
    await medDialog.getByLabel("Name").fill("Vitamin D");
    await medDialog.getByLabel("Dose as prescribed").fill("1 tablet");
    // Late, so it is still ahead: a dose from before the medicine was added is not expected.
    await medDialog.getByLabel("Time 1").fill("23:59");
    await medDialog.getByRole("button", { name: "Add medicine" }).click();
    await expect(medDialog).toBeHidden();
    const doses = medicines.getByRole("list", { name: "Today's doses" });
    await doses.getByRole("button", { name: "Mark Vitamin D at 11:59 PM taken" }).click();
    await expect(doses.getByText("Taken", { exact: true })).toBeVisible();

    const checkups = page.getByRole("region", { name: "Checkups" });
    await checkups.getByRole("button", { name: "Add" }).click();
    const checkupDialog = page.getByRole("dialog", { name: "Add a checkup" });
    await checkupDialog.getByLabel("Checkup").fill("Dental");
    await checkupDialog.getByLabel("Repeats every (months)").fill("6");
    await checkupDialog.getByRole("button", { name: "Add checkup" }).click();
    await expect(checkupDialog).toBeHidden();
    await checkups.getByRole("button", { name: "Mark Dental done today" }).click();
    await expect(checkups.getByText(/Last done/)).toBeVisible();
    // Scrolled to the bottom, the sticky top bar covers the trends chart; check from the top.
    await page.evaluate(() => window.scrollTo(0, 0));

    await settle(page);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const blocking = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(
      blocking.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
    ).toEqual([]);
  });

  test("check-in on a phone @mobile", async ({ authedPage: page }) => {
    await page.goto("/health");
    const checkIn = page.getByRole("region", { name: "Today's check-in" });
    await checkIn.getByLabel("Steps").fill("6000");
    await checkIn.getByRole("button", { name: "Save check-in" }).click();
    await expect(checkIn.getByText("6,000 steps")).toBeVisible();
  });
});
