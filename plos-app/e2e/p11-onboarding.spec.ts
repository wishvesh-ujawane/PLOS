/**
 * 11.6 First run (PRD J1, FR-ONB-01..03, DESIGN §14.14): the Board points to
 * setup; the wizard imports a fake Life-Board backup, reads a profile into
 * Approvals, saves the routine it pre-filled and ends on the Board.
 */
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./fixtures";
import { prismaTest } from "./helpers/db";
import { settle } from "./support/settle";

const BACKUP = path.join(process.cwd(), "tests", "fixtures", "lifeboard", "backup.json");
const PROFILE = `# About me
I live in Testville and do my best work in the morning.
My sister is Asha Example; her birthday is 14 March.
I wake at 6:30, work 9:30 to 18:00 and build my side project 20:00-21:00.`;

test.describe("J1 First run @mobile", () => {
  test("sets up PLOS from the Life-Board and a profile", async ({
    authedPage: page,
    e2eUserId,
    isMobile,
  }) => {
    await prismaTest().user.update({ where: { id: e2eUserId }, data: { onboardedAt: null } });

    await page.goto("/board");
    await expect(page.getByText("Let's set up your board")).toBeVisible();
    await page.getByRole("link", { name: "Set up", exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByRole("heading", { level: 1, name: "Set up PLOS" })).toBeVisible();

    // 1. Pillars: kept as they are.
    await expect(page.getByText("Step 1 of 5 · Pillars")).toBeVisible();
    await expect(page.getByLabel("Health")).toHaveValue("Health");
    if (!isMobile) {
      await settle(page);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(
        results.violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`),
      ).toEqual([]);
    }
    await page.getByRole("button", { name: "Continue" }).click();

    // 2. Life-Board backup → preview → import.
    await expect(page.getByText("Step 2 of 5 · Life-Board backup")).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles(BACKUP);
    await expect(page.getByText(/has 6 pillars, 1 90-day focus, 2 journal days/)).toBeVisible();
    await expect(
      page.getByText("1 vision photo isn't imported. Add it again on the Vision board."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await expect(page.getByText(/^Imported 6 pillars, 1 90-day focus/)).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();

    // 3. Profile → suggestions in Approvals; routine times found.
    await expect(page.getByText("Step 3 of 5 · Profile")).toBeVisible();
    await page.getByRole("button", { name: "Read my profile" }).click();
    await expect(page.getByText("Add your profile file or paste its text first.")).toBeVisible();
    await page.getByLabel("Or paste it here").fill(PROFILE);
    await page.getByRole("button", { name: "Read my profile" }).click();
    await expect(page.getByText(/^5 suggestions are waiting for you in Approvals/)).toBeVisible();
    await expect(
      page.getByText("Your routine times are filled in on the next step."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();

    // 4. Routine, pre-filled from the profile; the owner saves it.
    await expect(page.getByText("Step 4 of 5 · Routine")).toBeVisible();
    await expect(page.getByLabel("Wake up")).toHaveValue("06:30");
    await expect(page.getByLabel("Weekdays from")).toHaveValue("20:00");
    await page.getByRole("button", { name: "Save routine" }).click();
    await expect(page.getByText(/^Routine saved\./)).toBeVisible();
    await page.getByRole("button", { name: "Continue" }).click();

    // 5. Finance can wait; finishing opens the Board.
    await expect(page.getByText("Step 5 of 5 · Finance")).toBeVisible();
    await page.getByRole("button", { name: "Finish and open the Board" }).click();
    await expect(page).toHaveURL(/\/board$/);
    await expect(page.getByText("Ship the test app to ten users")).toBeVisible();
    await expect(page.getByText("Let's set up your board")).toBeHidden();

    await page.goto("/approvals");
    await expect(page.getByText("Asha Example (Sister)")).toBeVisible();
    await expect(page.getByText("Run a 10 km race")).toBeVisible();
  });
});
